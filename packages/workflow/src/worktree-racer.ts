import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { SpeculativeCandidate, SpeculativeRaceResult } from '@mozi/shared';
import { SpeculativeRacer } from './speculative.js';

export interface WorktreeCandidateOutcome {
  passRate: number;
  coverage?: number;
  comment: string;
}

export interface WorktreeRaceOptions {
  /** 主仓库根目录（必须是有效 git 仓库）。 */
  repoDir: string;
  /** 候选方案列表。 */
  candidates: SpeculativeCandidate[];
  /** 在独立 worktree 目录中执行单个候选方案并返回评分结果。 */
  executeInWorktree: (
    candidate: SpeculativeCandidate,
    worktreeDir: string,
  ) => Promise<WorktreeCandidateOutcome>;
  /** 竞速临时工作树根目录（默认 os.tmpdir()/mozi-race）。 */
  worktreeBaseDir?: string;
  /** 是否在裁决后将优胜分支改动以 --no-commit cherry-pick 到主仓库（默认 false，由调用方决定）。 */
  applyWinner?: boolean;
  /** 是否在清理时删除败者临时分支（默认 true）。 */
  cleanupLoserBranches?: boolean;
  /** 最大并发数（默认 3）。 */
  maxConcurrency?: number;
}

export interface WorktreeRaceDetailedResult extends SpeculativeRaceResult {
  appliedWinner: boolean;
  cleanedWorktrees: number;
  candidateCommits: Record<string, string | null>;
}

function runGit(cwd: string, ...args: string[]): { ok: boolean; stdout: string; stderr: string } {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', timeout: 60_000 });
  return {
    ok: r.status === 0,
    stdout: (r.stdout ?? '').trim(),
    stderr: (r.stderr ?? '').trim(),
  };
}

/**
 * 真实 Git Worktree 隔离投机竞速器：
 * 为每个候选策略创建独立 worktree + 分支，并发执行并评分，最后可选将优胜分支变更应用回主工作区并彻底清理临时 worktree。
 */
export class WorktreeSpeculativeRunner {
  public async run(opts: WorktreeRaceOptions): Promise<WorktreeRaceDetailedResult> {
    if (opts.candidates.length === 0) {
      throw new Error('At least one candidate is required for worktree speculative race');
    }
    if (!runGit(opts.repoDir, 'rev-parse', '--is-inside-work-tree').ok) {
      throw new Error(`Not a valid git repository: ${opts.repoDir}`);
    }

    const raceId = `race-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const baseDir = opts.worktreeBaseDir ?? path.join(os.tmpdir(), 'mozi-race', raceId);
    fs.mkdirSync(baseDir, { recursive: true });

    const createdWorktrees = new Map<string, { dir: string; branch: string }>();
    const candidateCommits: Record<string, string | null> = {};
    const maxConc = Math.max(1, opts.maxConcurrency ?? 3);

    let activeCount = 0;
    const waitQueue: Array<() => void> = [];
    const acquire = async (): Promise<void> => {
      if (activeCount < maxConc) {
        activeCount++;
        return;
      }
      await new Promise<void>((resolve) => waitQueue.push(resolve));
      activeCount++;
    };
    const release = (): void => {
      activeCount--;
      const next = waitQueue.shift();
      if (next) next();
    };

    try {
      const normalizedCandidates: SpeculativeCandidate[] = opts.candidates.map((c) => ({
        ...c,
        branchName: c.branchName || `mozi/race/${raceId}/${c.id}`,
      }));

      const racer = new SpeculativeRacer({
        executeCandidate: async (candidate) => {
          await acquire();
          const wtDir = path.join(baseDir, candidate.id.replace(/[^a-zA-Z0-9_-]/g, '_'));
          try {
            const addRes = runGit(opts.repoDir, 'worktree', 'add', wtDir, '-b', candidate.branchName);
            if (!addRes.ok) {
              throw new Error(`git worktree add failed: ${addRes.stderr || addRes.stdout}`);
            }
            createdWorktrees.set(candidate.id, { dir: wtDir, branch: candidate.branchName });

            const outcome = await opts.executeInWorktree(candidate, wtDir);

            // 若候选方案在 worktree 产生了文件变更，自动提交以便后续裁决与 cherry-pick
            const status = runGit(wtDir, 'status', '--porcelain');
            if (status.ok && status.stdout) {
              runGit(wtDir, 'add', '-A');
              const commitRes = runGit(
                wtDir,
                '-c',
                'user.name=Mozi Racer',
                '-c',
                'user.email=racer@mozi.local',
                'commit',
                '-m',
                `race(${candidate.id}): ${candidate.strategyName}`,
              );
              if (commitRes.ok) {
                const sha = runGit(wtDir, 'rev-parse', 'HEAD');
                candidateCommits[candidate.id] = sha.ok ? sha.stdout : null;
              } else {
                candidateCommits[candidate.id] = null;
              }
            } else {
              candidateCommits[candidate.id] = null;
            }

            return outcome;
          } finally {
            release();
          }
        },
      });

      const raceResult = await racer.race(normalizedCandidates);

      let appliedWinner = false;
      const winnerCommit = candidateCommits[raceResult.winnerCandidateId];
      if (opts.applyWinner && winnerCommit) {
        const pick = runGit(opts.repoDir, 'cherry-pick', '--no-commit', winnerCommit);
        appliedWinner = pick.ok;
      }

      // 清理 worktree 目录（必须在删分支前移除 worktree）
      let cleanedWorktrees = 0;
      for (const { dir } of createdWorktrees.values()) {
        runGit(opts.repoDir, 'worktree', 'remove', '--force', dir);
        fs.rmSync(dir, { recursive: true, force: true });
        cleanedWorktrees++;
      }
      fs.rmSync(baseDir, { recursive: true, force: true });

      if (opts.cleanupLoserBranches !== false) {
        for (const [candId, { branch }] of createdWorktrees.entries()) {
          if (candId !== raceResult.winnerCandidateId) {
            runGit(opts.repoDir, 'branch', '-D', branch);
          }
        }
      }

      return {
        ...raceResult,
        appliedWinner,
        cleanedWorktrees,
        candidateCommits,
      };
    } catch (err) {
      // 异常路径同样保证彻底清理 worktree，不留脏目录
      for (const { dir } of createdWorktrees.values()) {
        runGit(opts.repoDir, 'worktree', 'remove', '--force', dir);
        fs.rmSync(dir, { recursive: true, force: true });
      }
      fs.rmSync(baseDir, { recursive: true, force: true });
      throw err;
    }
  }
}
