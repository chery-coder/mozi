import { describe, it, expect } from 'vitest';
import { parseTestOutput, detectRunner } from '../parser.js';
import { findAffectedTests } from '../affected.js';

describe('Structured Test Output Parser', () => {
  it('detects runner correctly from hints and raw logs', () => {
    expect(detectRunner('RUN v2.1.8 vitest')).toBe('vitest');
    expect(detectRunner('PASS src/index.test.ts\nFAIL src/foo.test.ts')).toBe('jest');
    expect(detectRunner('=== FAILURES ===\n1 failed, 2 passed in 0.12s')).toBe('pytest');
    expect(detectRunner('--- FAIL: TestFoo (0.01s)')).toBe('go');
  });

  it('parses Vitest failure report into structured failure assertions', () => {
    const rawVitest = `
 RUN  v2.1.9 D:/codex/mozi/packages/code-intel

 ❯ src/__tests__/code-intel.test.ts (3 tests | 1 failed) 17ms
   × Code Intelligence > CodeIntelService provides heuristic definition 11ms
     → expected 'export function' to contain 'interface TestOptions'

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/__tests__/code-intel.test.ts > Code Intelligence > CodeIntelService provides heuristic definition
AssertionError: expected 'export function' to contain 'interface TestOptions'

Expected: "interface TestOptions"
Received: "export function"

 ❯ src/__tests__/code-intel.test.ts:73:38
     71|       const defs = await service.getDefinition(tmpFile, 5, 20);

 Test Files  1 failed (1)
      Tests  1 failed | 2 passed (3)
   Duration  1.35s
`;

    const res = parseTestOutput(rawVitest, 'vitest');
    expect(res.runner).toBe('vitest');
    expect(res.passed).toBe(false);
    expect(res.total).toBe(3);
    expect(res.failedCount).toBe(1);
    expect(res.passedCount).toBe(2);
    expect(res.durationMs).toBe(1350);
    expect(res.failures.length).toBeGreaterThanOrEqual(1);

    const f = res.failures[0];
    expect(f?.expected).toBe('"interface TestOptions"');
    expect(f?.actual).toBe('"export function"');
    expect(f?.errorMessage).toContain('AssertionError');
  });

  it('parses successful test run', () => {
    const rawPassed = `
 RUN  v2.1.9 D:/codex/mozi/packages/tools

 ✓ src/__tests__/tools.test.ts (15 tests) 120ms

 Test Files  1 passed (1)
      Tests  15 passed (15)
   Duration  450ms
`;
    const res = parseTestOutput(rawPassed, 'vitest');
    expect(res.passed).toBe(true);
    expect(res.failedCount).toBe(0);
    expect(res.passedCount).toBe(15);
    expect(res.failures.length).toBe(0);
  });

  it('finds affected test files based on source changes', () => {
    const affected = findAffectedTests({
      changedFiles: ['packages/core/src/session.ts', 'packages/tools/src/__tests__/patch.test.ts'],
      workspaceRoot: process.cwd(),
    });
    expect(affected).toContain('packages/tools/src/__tests__/patch.test.ts');
  });
});
