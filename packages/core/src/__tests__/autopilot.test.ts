import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ProviderRegistry, ScriptedProvider } from '@mozi/providers';
import { PrAutopilotService, autoApproveGateway, createEngineAsync } from '../index.js';

const tempDirs: string[] = [];
function makeTmp(prefix: string): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(d);
  return d;
}

afterEach(() => {
  while (tempDirs.length) {
    const d = tempDirs.pop();
    if (d) fs.rmSync(d, { recursive: true, force: true });
  }
});

describe('Phase 5: PrAutopilotService (PR Review & CI Auto-Fix)', () => {
  it('reviews a Pull Request from gh diff and optionally posts comment', async () => {
    const ws = makeTmp('mozi-autopilot-pr-');
    const sessDir = makeTmp('mozi-autopilot-sess-');
    const reg = new ProviderRegistry().register(
      new ScriptedProvider([{ content: '## Review\n未发现阻塞问题，建议 Approve。' }], 'scripted', 'deepseek-chat'),
    );
    reg.alias('executor', 'scripted');
    reg.alias('deepseek-chat', 'scripted');
    const created = await createEngineAsync({
      sessionDir: sessDir,
      workspaceRoot: ws,
      providers: reg,
      approval: autoApproveGateway('allow'),
    });

    const ghCalls: string[][] = [];
    const autopilot = new PrAutopilotService();
    const report = await autopilot.reviewPullRequest({
      workspaceRoot: ws,
      prNumber: 42,
      engine: created.engine,
      postComment: true,
      ghRunner: (args) => {
        ghCalls.push(args);
        if (args[1] === 'view') return { ok: true, stdout: JSON.stringify({ title: 'feat: add cache' }), stderr: '' };
        if (args[1] === 'diff') return { ok: true, stdout: 'diff --git a/a.ts b/a.ts\n+export const x = 1;', stderr: '' };
        return { ok: true, stdout: 'comment posted', stderr: '' };
      },
    });

    expect(report.title).toBe('feat: add cache');
    expect(report.reviewMarkdown).toContain('Approve');
    expect(report.postedComment).toBe(true);
    expect(ghCalls.some((a) => a[0] === 'pr' && a[1] === 'comment')).toBe(true);
    await created.dispose();
  });

  it('auto-fixes CI failure log and verifies with SelfHealingRunner', async () => {
    const ws = makeTmp('mozi-autopilot-ci-');
    const sessDir = makeTmp('mozi-autopilot-ci-sess-');
    const reg = new ProviderRegistry().register(
      new ScriptedProvider([{ content: '已修复空指针校验。' }], 'scripted', 'deepseek-chat'),
    );
    reg.alias('executor', 'scripted');
    reg.alias('deepseek-chat', 'scripted');
    const created = await createEngineAsync({
      sessionDir: sessDir,
      workspaceRoot: ws,
      providers: reg,
      approval: autoApproveGateway('allow'),
    });

    const autopilot = new PrAutopilotService();
    const res = await autopilot.autoFixCiFailure({
      workspaceRoot: ws,
      engine: created.engine,
      runId: '998877',
      ghRunner: () => ({ ok: true, stdout: 'TypeError: Cannot read properties of undefined', stderr: '' }),
      testExecutor: async () => ({
        runner: 'vitest',
        passed: true,
        total: 5,
        passedCount: 5,
        failedCount: 0,
        durationMs: 20,
        failures: [],
        rawSummary: '5 passed',
      }),
    });

    expect(res.runId).toBe('998877');
    expect(res.rootCauseSummary).toContain('空指针');
    expect(res.selfHeal.passed).toBe(true);
    await created.dispose();
  });
});
