/**
 * 自治 PR 审阅与 CI 故障自愈模板（Phase 5）。
 *
 * 基于 `gh` CLI（可注入 mock runner 以便离线单测）+ AgentEngine + SelfHealingRunner，
 * 默认只读拉取与本地验证，任何向远端发表评论/提交动作均由显式开关控制并受 PolicyEngine 约束。
 */
import { spawnSync } from 'node:child_process';
import type { TestRunResult } from '@mozi/shared';
import type { AgentEngine } from '../engine/agent-engine.js';
import { SelfHealingRunner, type SelfHealResult } from '../engine/self-heal.js';

export type GhCommandRunner = (
  args: string[],
  cwd: string,
) => { ok: boolean; stdout: string; stderr: string };

function defaultGhRunner(args: string[], cwd: string): { ok: boolean; stdout: string; stderr: string } {
  const r = spawnSync('gh', args, { cwd, encoding: 'utf8', timeout: 30_000 });
  return {
    ok: r.status === 0,
    stdout: (r.stdout ?? '').trim(),
    stderr: (r.stderr ?? '').trim(),
  };
}

export interface PrReviewOptions {
  workspaceRoot: string;
  prNumber: number;
  engine: AgentEngine;
  sessionId?: string;
  /** 是否把审阅结论回写到 PR 评论（默认 false，安全只读）。 */
  postComment?: boolean;
  ghRunner?: GhCommandRunner;
}

export interface PrReviewReport {
  prNumber: number;
  title: string;
  reviewMarkdown: string;
  postedComment: boolean;
  diffChars: number;
}

export interface CiAutoFixOptions {
  workspaceRoot: string;
  engine: AgentEngine;
  sessionId?: string;
  /** GitHub Actions Run ID（与 failureLog 二选一）。 */
  runId?: string;
  /** 直接提供的失败日志文本（便于非 GitHub CI 或单测）。 */
  failureLog?: string;
  testCommand?: string;
  maxAttempts?: number;
  ghRunner?: GhCommandRunner;
  testExecutor?: (opts: { command: string; cwd: string; timeoutMs?: number }) => Promise<TestRunResult>;
}

export interface CiAutoFixReport {
  runId?: string;
  rootCauseSummary: string;
  selfHeal: SelfHealResult;
}

export class PrAutopilotService {
  public async reviewPullRequest(opts: PrReviewOptions): Promise<PrReviewReport> {
    const runGh = opts.ghRunner ?? defaultGhRunner;
    const metaRes = runGh(
      ['pr', 'view', String(opts.prNumber), '--json', 'title,body,baseRefName,headRefName,files'],
      opts.workspaceRoot,
    );
    if (!metaRes.ok) {
      throw new Error(`gh pr view #${opts.prNumber} failed: ${metaRes.stderr || metaRes.stdout}`);
    }
    const diffRes = runGh(['pr', 'diff', String(opts.prNumber)], opts.workspaceRoot);
    if (!diffRes.ok) {
      throw new Error(`gh pr diff #${opts.prNumber} failed: ${diffRes.stderr || diffRes.stdout}`);
    }

    let title = `PR #${opts.prNumber}`;
    try {
      const parsed = JSON.parse(metaRes.stdout) as { title?: string };
      if (parsed.title) title = parsed.title;
    } catch {
      // ignore non-json metadata
    }

    const diffSnippet = diffRes.stdout.slice(0, 24_000);
    const prompt = [
      `请对 Pull Request #${opts.prNumber}（${title}）进行严格工程 Code Review。`,
      '请按以下 4 个部分给出精准、可落地的 Markdown 审阅意见：',
      '1. 正确性与边界风险（Bug / 并发 / 资源泄漏）',
      '2. 安全与权限边界',
      '3. 测试覆盖缺口',
      '4. 结论（Approve / Request Changes）',
      '',
      'PR Diff:',
      '```diff',
      diffSnippet,
      '```',
    ].join('\n');

    const sid = opts.sessionId ?? `autopilot-pr-${opts.prNumber}-${Date.now().toString(36)}`;
    let reviewMarkdown = '';
    for await (const ev of opts.engine.run({ sessionId: sid, text: prompt })) {
      if (ev.type === 'message.completed' && ev.message.content) {
        reviewMarkdown = ev.message.content;
      }
    }

    let postedComment = false;
    if (opts.postComment && reviewMarkdown.trim()) {
      const postRes = runGh(
        ['pr', 'comment', String(opts.prNumber), '--body', reviewMarkdown],
        opts.workspaceRoot,
      );
      postedComment = postRes.ok;
    }

    return {
      prNumber: opts.prNumber,
      title,
      reviewMarkdown,
      postedComment,
      diffChars: diffRes.stdout.length,
    };
  }

  public async autoFixCiFailure(opts: CiAutoFixOptions): Promise<CiAutoFixReport> {
    const runGh = opts.ghRunner ?? defaultGhRunner;
    let logText = opts.failureLog ?? '';
    if (!logText && opts.runId) {
      const res = runGh(['run', 'view', opts.runId, '--log-failed'], opts.workspaceRoot);
      if (!res.ok) {
        throw new Error(`gh run view ${opts.runId} failed: ${res.stderr || res.stdout}`);
      }
      logText = res.stdout;
    }
    if (!logText.trim()) {
      throw new Error('autoFixCiFailure requires either failureLog or runId');
    }

    const sid = opts.sessionId ?? `autopilot-ci-${opts.runId ?? 'local'}-${Date.now().toString(36)}`;
    let rootCauseSummary = '';
    for await (const ev of opts.engine.run({
      sessionId: sid,
      text: [
        '以下为 CI 流水线失败日志，请定位根因并做最小化修复：',
        '```',
        logText.slice(0, 16_000),
        '```',
      ].join('\n'),
    })) {
      if (ev.type === 'message.completed' && ev.message.content) {
        rootCauseSummary = ev.message.content;
      }
    }

    const healer = new SelfHealingRunner();
    const selfHeal = await healer.run({
      engine: opts.engine,
      sessionId: sid,
      workspaceRoot: opts.workspaceRoot,
      testCommand: opts.testCommand,
      maxAttempts: opts.maxAttempts ?? 3,
      affectedOnly: false,
      testExecutor: opts.testExecutor,
    });

    return {
      ...(opts.runId ? { runId: opts.runId } : {}),
      rootCauseSummary,
      selfHeal,
    };
  }
}
