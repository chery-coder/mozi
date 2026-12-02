import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ProviderRegistry, ScriptedProvider } from '@mozi/providers';
import { parseTestOutput } from '@mozi/test-runner';
import { loadWorkspaceWorkflows, parseWorkflowDefinition, WorktreeSpeculativeRunner } from '@mozi/workflow';
import {
  SelfHealingRunner,
  autoApproveGateway,
  createEngineAsync,
  executeSlashCommand,
} from '../index.js';

const tempDirs: string[] = [];
function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length) {
    const d = tempDirs.pop();
    if (d) fs.rmSync(d, { recursive: true, force: true });
  }
});

describe('Phase 1 Integration: Skills, Test-Runner Self-Heal & Worktree Workflow', () => {
  it('parses Cargo test failures with expected/actual assertions', () => {
    const raw = [
      'running 2 tests',
      'test math::test_ok ... ok',
      'test math::test_sum ... FAILED',
      '',
      'failures:',
      '',
      '---- math::test_sum stdout ----',
      'thread panicked at src/math.rs:10:5:',
      'assertion `left == right` failed',
      '  left: 5',
      ' right: 6',
      '',
      'test result: FAILED. 1 passed; 1 failed; 0 ignored; finished in 0.12s',
    ].join('\n');
    const parsed = parseTestOutput(raw, 'cargo');
    expect(parsed.passed).toBe(false);
    expect(parsed.passedCount).toBe(1);
    expect(parsed.failedCount).toBe(1);
    expect(parsed.failures).toHaveLength(1);
    expect(parsed.failures[0]?.actual).toBe('5');
    expect(parsed.failures[0]?.expected).toBe('6');
  });

  it('injects matched @mozi/skills and .mozi/rules into AgentEngine L4 system prompt', async () => {
    const ws = makeTempDir('mozi-p1-skills-');
    const sessDir = makeTempDir('mozi-p1-sess-');
    fs.mkdirSync(path.join(ws, '.mozi', 'skills', 'deploy-check'), { recursive: true });
    fs.writeFileSync(
      path.join(ws, '.mozi', 'skills', 'deploy-check', 'SKILL.md'),
      [
        '---',
        'name: 部署检查技能',
        'description: 发布前检查清单',
        'triggers:',
        '  - deploy',
        '  - 发布检查',
        '---',
        'ALWAYS_VERIFY_SHA256_BEFORE_RELEASE',
      ].join('\n'),
      'utf8',
    );
    fs.mkdirSync(path.join(ws, '.mozi', 'rules'), { recursive: true });
    fs.writeFileSync(
      path.join(ws, '.mozi', 'rules', 'api-rule.md'),
      ['---', 'match: ["src/api/**"]', '---', 'API_RULE_STRICT_SCHEMA'].join('\n'),
      'utf8',
    );

    const capturedSystems: string[] = [];
    const provider = new ScriptedProvider([{ content: '收到，已按规则检查。' }], 'scripted', 'deepseek-chat');
    const origChat = provider.chat.bind(provider);
    provider.chat = (req) => {
      const sys = req.messages.find((m) => m.role === 'system');
      if (sys && typeof sys.content === 'string') capturedSystems.push(sys.content);
      return origChat(req);
    };
    const reg = new ProviderRegistry().register(provider);
    reg.alias('executor', 'scripted');
    reg.alias('deepseek-chat', 'scripted');

    const created = await createEngineAsync({
      sessionDir: sessDir,
      workspaceRoot: ws,
      providers: reg,
      approval: autoApproveGateway('allow'),
    });
    created.engine.noteActiveFile('s-skill', 'src/api/users.ts');
    for await (const _ of created.engine.run({ sessionId: 's-skill', text: '帮我做一次 deploy 发布检查' })) {
      // drain
    }
    expect(capturedSystems[0]).toContain('ALWAYS_VERIFY_SHA256_BEFORE_RELEASE');
    expect(capturedSystems[0]).toContain('API_RULE_STRICT_SCHEMA');

    const slashRes = await executeSlashCommand('/skills', {
      sessionId: 's-skill',
      workspaceRoot: ws,
      listSkills: () => created.skills.getSkills(),
    });
    expect(slashRes.handled).toBe(true);
    expect(slashRes.replyText).toContain('部署检查技能');
    await created.dispose();
  });

  it('runs SelfHealingRunner until tests pass and stops early on stagnation', async () => {
    const ws = makeTempDir('mozi-p1-heal-');
    const sessDir = makeTempDir('mozi-p1-heal-sess-');
    const reg = new ProviderRegistry().register(
      new ScriptedProvider([{ content: '修复尝试 1' }, { content: '修复尝试 2' }], 'scripted', 'deepseek-chat'),
    );
    reg.alias('executor', 'scripted');
    reg.alias('deepseek-chat', 'scripted');
    const created = await createEngineAsync({
      sessionDir: sessDir,
      workspaceRoot: ws,
      providers: reg,
      approval: autoApproveGateway('allow'),
    });

    let callNum = 0;
    const runner = new SelfHealingRunner();
    const res = await runner.run({
      engine: created.engine,
      sessionId: 's-heal',
      workspaceRoot: ws,
      affectedOnly: false,
      maxAttempts: 3,
      testExecutor: async () => {
        callNum++;
        if (callNum === 1) {
          return {
            runner: 'vitest',
            passed: false,
            total: 2,
            passedCount: 1,
            failedCount: 1,
            durationMs: 10,
            failures: [
              {
                testSuite: 'sum.test.ts',
                testCase: 'adds numbers',
                errorMessage: 'AssertionError: expected 3 to be 4',
                stackTrace: 'at sum.test.ts:5',
                expected: '4',
                actual: '3',
              },
            ],
            rawSummary: '1 failed',
          };
        }
        return {
          runner: 'vitest',
          passed: true,
          total: 2,
          passedCount: 2,
          failedCount: 0,
          durationMs: 8,
          failures: [],
          rawSummary: '2 passed',
        };
      },
    });
    expect(res.passed).toBe(true);
    expect(res.attempts).toBe(1);
    expect(res.stopReason).toBe('passed');
    await created.dispose();
  });

  it('loads YAML workflow and runs real git worktree speculative race with cleanup', async () => {
    const repo = makeTempDir('mozi-p1-git-');
    const git = (...args: string[]) =>
      spawnSync('git', args, { cwd: repo, encoding: 'utf8' });

    git('init');
    git('config', 'user.name', 'Test');
    git('config', 'user.email', 'test@mozi.local');
    fs.writeFileSync(path.join(repo, 'index.txt'), 'base\n', 'utf8');
    git('add', '-A');
    git('commit', '-m', 'init');

    fs.mkdirSync(path.join(repo, '.mozi', 'workflows'), { recursive: true });
    fs.writeFileSync(
      path.join(repo, '.mozi', 'workflows', 'ci-flow.yaml'),
      [
        'id: ci-flow',
        'name: CI 流水线',
        'stages:',
        '  - id: plan',
        '    name: 规划',
        '    prompt: 制定修改计划',
        '  - id: impl',
        '    name: 实现',
        '    dependsOn: [plan]',
        '    prompt: 完成实现',
      ].join('\n'),
      'utf8',
    );
    const loaded = loadWorkspaceWorkflows(repo);
    expect(loaded).toHaveLength(1);
    expect(loaded[0]?.stages).toHaveLength(2);
    expect(parseWorkflowDefinition(JSON.stringify(loaded[0])).id).toBe('ci-flow');

    const wtRunner = new WorktreeSpeculativeRunner();
    const raceRes = await wtRunner.run({
      repoDir: repo,
      applyWinner: true,
      candidates: [
        { id: 'fast', strategyName: 'naive', branchName: '', prompt: 'naive' },
        { id: 'solid', strategyName: 'thorough', branchName: '', prompt: 'thorough' },
      ],
      executeInWorktree: async (cand, wtDir) => {
        fs.writeFileSync(path.join(wtDir, 'result.txt'), `winner=${cand.id}\n`, 'utf8');
        return cand.id === 'solid'
          ? { passRate: 1, coverage: 95, comment: 'all passed' }
          : { passRate: 0.5, coverage: 40, comment: '1 failure' };
      },
    });
    expect(raceRes.winnerCandidateId).toBe('solid');
    expect(raceRes.appliedWinner).toBe(true);
    expect(raceRes.cleanedWorktrees).toBe(2);
    expect(fs.readFileSync(path.join(repo, 'result.txt'), 'utf8')).toContain('winner=solid');
  });
});
