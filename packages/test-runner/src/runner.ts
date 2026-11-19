import { spawn } from 'node:child_process';
import type { SupportedRunner, TestRunResult } from '@mozi/shared';
import { parseTestOutput } from './parser.js';

export interface ExecuteTestOptions {
  command: string;
  args?: string[];
  cwd: string;
  timeoutMs?: number;
  runnerHint?: SupportedRunner;
}

export async function executeTests(options: ExecuteTestOptions): Promise<TestRunResult> {
  const { command, args = [], cwd, timeoutMs = 60000, runnerHint } = options;

  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    const start = Date.now();

    const proc = spawn(command, args, {
      cwd,
      shell: process.platform === 'win32',
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const timer = setTimeout(() => {
      proc.kill();
      const duration = Date.now() - start;
      resolve({
        runner: runnerHint ?? 'generic',
        passed: false,
        total: 1,
        passedCount: 0,
        failedCount: 1,
        durationMs: duration,
        failures: [
          {
            testSuite: 'TestRunnerTimeout',
            testCase: command,
            errorMessage: `Test execution timed out after ${timeoutMs}ms`,
            stackTrace: '',
          },
        ],
        rawSummary: `✗ Timed out after ${timeoutMs}ms`,
      });
    }, timeoutMs);

    proc.stdout?.on('data', (c: Buffer) => {
      stdout += c.toString('utf8');
    });

    proc.stderr?.on('data', (c: Buffer) => {
      stderr += c.toString('utf8');
    });

    proc.on('close', () => {
      clearTimeout(timer);
      const combined = stdout + (stderr ? `\n--- stderr ---\n${stderr}` : '');
      const parsed = parseTestOutput(combined, runnerHint);
      if (parsed.durationMs === 0) {
        parsed.durationMs = Date.now() - start;
      }
      resolve(parsed);
    });

    proc.on('error', (err) => {
      clearTimeout(timer);
      resolve({
        runner: runnerHint ?? 'generic',
        passed: false,
        total: 1,
        passedCount: 0,
        failedCount: 1,
        durationMs: Date.now() - start,
        failures: [
          {
            testSuite: 'TestProcessError',
            testCase: command,
            errorMessage: err.message,
            stackTrace: err.stack || '',
          },
        ],
        rawSummary: `✗ Failed to spawn test process: ${err.message}`,
      });
    });
  });
}
