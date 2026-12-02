import { spawnSync } from 'node:child_process';
import type { AgentEvent, TestFailureAssertion, TestRunResult } from '@mozi/shared';
import { executeTests, findAffectedTests } from '@mozi/test-runner';
import type { AgentEngine } from './agent-engine.js';

export interface SelfHealOptions {
  engine: AgentEngine;
  sessionId: string;
  workspaceRoot: string;
  /** 测试命令（默认 pnpm test）。 */
  testCommand?: string;
  /** 最大自愈修复轮次（默认 3，不含第 0 轮初检）。 */
  maxAttempts?: number;
  /** 是否自动根据 git 变更筛选受影响单测（默认 true）。 */
  affectedOnly?: boolean;
  /** 显式指定变更文件列表；省略时自动通过 git diff / status 探测。 */
  changedFiles?: string[];
  /** 单次测试超时毫秒数（默认 60000）。 */
  timeoutMs?: number;
  /** 测试执行器注入（供离线单测 mock）。 */
  testExecutor?: (opts: { command: string; cwd: string; timeoutMs?: number }) => Promise<TestRunResult>;
  /** 过程事件回调。 */
  onEvent?: (event: AgentEvent) => void;
}

export interface SelfHealAttemptLog {
  attempt: number;
  command: string;
  passed: boolean;
  failedCount: number;
  summary: string;
}

export interface SelfHealResult {
  passed: boolean;
  attempts: number;
  stopReason: 'passed' | 'max_attempts' | 'stagnated' | 'error';
  lastTestResult: TestRunResult;
  history: SelfHealAttemptLog[];
}

function detectGitChangedFiles(workspaceRoot: string): string[] {
  const r = spawnSync('git', ['status', '--porcelain'], {
    cwd: workspaceRoot,
    encoding: 'utf8',
    timeout: 10_000,
  });
  if (r.status !== 0 || !r.stdout) return [];
  return r.stdout
    .split(/\r?\n/)
    .map((line) => line.slice(3).trim())
    .filter(Boolean);
}

function failureFingerprint(failures: TestFailureAssertion[]): string {
  return failures
    .map((f) => `${f.testSuite}::${f.testCase}::${f.errorMessage.slice(0, 120)}`)
    .sort()
    .join('|');
}

function buildRepairPrompt(attempt: number, maxAttempts: number, res: TestRunResult): string {
  const details = res.failures
    .slice(0, 10)
    .map((f, idx) => {
      const parts = [
        `[${idx + 1}] ${f.testSuite} > ${f.testCase}`,
        `Error: ${f.errorMessage}`,
      ];
      if (f.expected !== undefined || f.actual !== undefined) {
        parts.push(`Expected: ${f.expected ?? '(none)'} | Actual: ${f.actual ?? '(none)'}`);
      }
      if (f.stackTrace) {
        parts.push(`Stack:\n${f.stackTrace}`);
      }
      return parts.join('\n');
    })
    .join('\n\n');

  return [
    `[自动测试自愈第 ${attempt}/${maxAttempts} 轮] 测试运行失败，请定位根因并做最小化精准修复，不要删除或弱化有效断言。`,
    `测试摘要：${res.rawSummary}`,
    '',
    '结构化失败断言：',
    details || '(无具体失败堆栈，请结合测试输出检查)',
  ].join('\n');
}

/**
 * 测试驱动自愈执行器：
 * 1. 自动识别受影响测试并执行；
 * 2. 若失败，提取结构化断言误差驱动 AgentEngine 修复；
 * 3. 具备最大轮次限制与连续相同失败指纹熔断机制，防止死循环烧 Token。
 */
export class SelfHealingRunner {
  public async run(opts: SelfHealOptions): Promise<SelfHealResult> {
    const maxAttempts = Math.max(0, opts.maxAttempts ?? 3);
    const runExec = opts.testExecutor ?? executeTests;
    const baseCommand = opts.testCommand || 'pnpm test';

    const buildCmd = (): string => {
      if (opts.affectedOnly === false) return baseCommand;
      const changed = opts.changedFiles?.length
        ? opts.changedFiles
        : detectGitChangedFiles(opts.workspaceRoot);
      if (!changed.length) return baseCommand;
      const affected = findAffectedTests({
        changedFiles: changed,
        workspaceRoot: opts.workspaceRoot,
      });
      if (!affected.length) return baseCommand;
      return `${baseCommand} -- ${affected.join(' ')}`;
    };

    const history: SelfHealAttemptLog[] = [];
    let cmd = buildCmd();
    let lastResult = await runExec({
      command: cmd,
      cwd: opts.workspaceRoot,
      timeoutMs: opts.timeoutMs ?? 60_000,
    });
    history.push({
      attempt: 0,
      command: cmd,
      passed: lastResult.passed,
      failedCount: lastResult.failedCount,
      summary: lastResult.rawSummary,
    });

    if (lastResult.passed) {
      return {
        passed: true,
        attempts: 0,
        stopReason: 'passed',
        lastTestResult: lastResult,
        history,
      };
    }

    let prevFp = failureFingerprint(lastResult.failures);
    let stagnantRounds = 0;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const repairPrompt = buildRepairPrompt(attempt, maxAttempts, lastResult);
      for await (const ev of opts.engine.run({
        sessionId: opts.sessionId,
        text: repairPrompt,
      })) {
        opts.onEvent?.(ev);
      }

      cmd = buildCmd();
      lastResult = await runExec({
        command: cmd,
        cwd: opts.workspaceRoot,
        timeoutMs: opts.timeoutMs ?? 60_000,
      });
      history.push({
        attempt,
        command: cmd,
        passed: lastResult.passed,
        failedCount: lastResult.failedCount,
        summary: lastResult.rawSummary,
      });

      if (lastResult.passed) {
        return {
          passed: true,
          attempts: attempt,
          stopReason: 'passed',
          lastTestResult: lastResult,
          history,
        };
      }

      const nextFp = failureFingerprint(lastResult.failures);
      if (nextFp && nextFp === prevFp) {
        stagnantRounds++;
        if (stagnantRounds >= 2) {
          return {
            passed: false,
            attempts: attempt,
            stopReason: 'stagnated',
            lastTestResult: lastResult,
            history,
          };
        }
      } else {
        stagnantRounds = 0;
        prevFp = nextFp;
      }
    }

    return {
      passed: false,
      attempts: maxAttempts,
      stopReason: 'max_attempts',
      lastTestResult: lastResult,
      history,
    };
  }
}
