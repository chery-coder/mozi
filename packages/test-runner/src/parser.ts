import type { SupportedRunner, TestFailureAssertion, TestRunResult } from '@mozi/shared';

export function detectRunner(output: string, commandHint?: string): SupportedRunner {
  const hint = (commandHint || '').toLowerCase();
  if (hint.includes('vitest')) return 'vitest';
  if (hint.includes('jest')) return 'jest';
  if (hint.includes('pytest')) return 'pytest';
  if (hint.includes('go test')) return 'go';
  if (hint.includes('cargo test')) return 'cargo';

  if (output.includes('vitest') || output.includes('RUN  v2.') || output.includes('Test Files')) return 'vitest';
  if (output.includes('pytest') || output.includes('=== FAILURES ===') || output.includes('passed in')) return 'pytest';
  if (output.includes('--- FAIL:') || output.includes('FAIL\t')) return 'go';
  if (output.includes('failures:') && output.includes('test result: FAILED.')) return 'cargo';
  if (output.includes('PASS ') || output.includes('FAIL ') || output.includes('jest')) return 'jest';

  return 'generic';
}

export function parseTestOutput(rawOutput: string, runnerHint?: SupportedRunner): TestRunResult {
  const runner = runnerHint ?? detectRunner(rawOutput);
  const cleanOutput = rawOutput.replace(/\x1B\[[0-?]*[ -/]*[@-~]/g, ''); // 移除 ANSI 颜色
  const lines = cleanOutput.split(/\r?\n/);

  let passed = true;
  let total = 0;
  let passedCount = 0;
  let failedCount = 0;
  let durationMs = 0;
  const failures: TestFailureAssertion[] = [];

  if (runner === 'vitest' || runner === 'jest') {
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i] ?? '';
      const testsMatch = line.match(/Tests\s*:?\s*(?:(\d+)\s+failed)?(?:[,\s|]+)?(?:(\d+)\s+passed)?(?:[,\s|]+)?(?:\((\d+)\)|(\d+)\s+total)/i);
      if (testsMatch) {
        const fail = testsMatch[1] ? parseInt(testsMatch[1], 10) : 0;
        const pass = testsMatch[2] ? parseInt(testsMatch[2], 10) : 0;
        const tot = testsMatch[3] ? parseInt(testsMatch[3], 10) : (testsMatch[4] ? parseInt(testsMatch[4], 10) : pass + fail);
        failedCount = fail;
        passedCount = pass;
        total = tot;
        if (fail > 0) passed = false;
      }

      const durMatch = line.match(/Duration\s+([\d.]+)(s|ms)/i) || line.match(/Time:\s+([\d.]+)\s*(s|ms)/i);
      if (durMatch && durMatch[1] && durMatch[2]) {
        const val = parseFloat(durMatch[1]);
        durationMs = durMatch[2].toLowerCase() === 's' ? Math.round(val * 1000) : Math.round(val);
      }

      // 匹配 FAIL 块
      if (line.trim().startsWith('FAIL ')) {
        const failTitle = line.replace(/^\s*FAIL\s+/, '').trim();
        const stackLines: string[] = [];
        let expectedStr: string | undefined;
        let actualStr: string | undefined;
        let errorMsg = failTitle;

        let j = i + 1;
        while (j < lines.length && j < i + 40) {
          const subLine = lines[j] ?? '';
          if (subLine.trim().startsWith('FAIL ') || subLine.includes('Test Files')) {
            break;
          }
          if (subLine.includes('AssertionError:') || subLine.includes('Error:')) {
            errorMsg = subLine.trim();
          }
          if (subLine.includes('Expected:')) {
            expectedStr = subLine.replace(/.*Expected:\s*/, '').trim();
          }
          if (subLine.includes('Received:') || subLine.includes('Actual:')) {
            actualStr = subLine.replace(/.*(?:Received|Actual):\s*/, '').trim();
          }
          if (subLine.trim().startsWith('❯') || subLine.trim().startsWith('at ')) {
            stackLines.push(subLine.trim());
          }
          j++;
        }

        failures.push({
          testSuite: failTitle.split('>')[0]?.trim() || failTitle,
          testCase: failTitle.split('>').slice(1).join('>').trim() || failTitle,
          errorMessage: errorMsg,
          stackTrace: stackLines.slice(0, 5).join('\n'),
          expected: expectedStr,
          actual: actualStr,
        });
      }
    }
  } else if (runner === 'pytest') {
    for (const line of lines) {
      const match = line.match(/(=+)\s*(?:(\d+)\s+failed)?(?:[,\s]+)?(?:(\d+)\s+passed)?.*?in\s+([\d.]+)s\s*(=+)/i);
      if (match) {
        const fail = match[2] ? parseInt(match[2], 10) : 0;
        const pass = match[3] ? parseInt(match[3], 10) : 0;
        failedCount = fail;
        passedCount = pass;
        total = pass + fail;
        if (fail > 0) passed = false;
        if (match[4]) durationMs = Math.round(parseFloat(match[4]) * 1000);
      }
      if (line.startsWith('FAILED ') || line.startsWith('ERROR ')) {
        const parts = line.split(' - ');
        failures.push({
          testSuite: parts[0]?.trim() || line,
          testCase: parts[0]?.trim() || line,
          errorMessage: parts[1]?.trim() || line,
          stackTrace: line,
        });
      }
    }
  } else if (runner === 'go') {
    for (const line of lines) {
      if (line.startsWith('--- FAIL:')) {
        const match = line.match(/--- FAIL:\s+([A-Za-z0-9_]+)\s+\(([\d.]+)s\)/);
        if (match && match[1]) {
          failedCount++;
          passed = false;
          failures.push({
            testSuite: 'go-test',
            testCase: match[1],
            errorMessage: `Go test failure: ${match[1]}`,
            stackTrace: line,
          });
        }
      } else if (line.startsWith('--- PASS:')) {
        passedCount++;
      }
    }
    total = passedCount + failedCount;
  } else {
    const hasFail = cleanOutput.includes('FAIL') || cleanOutput.includes('Error:') || cleanOutput.includes('failed');
    passed = !hasFail;
    if (hasFail) {
      failedCount = 1;
      failures.push({
        testSuite: 'generic-suite',
        testCase: 'generic-test',
        errorMessage: cleanOutput.slice(0, 300),
        stackTrace: '',
      });
    } else {
      passedCount = 1;
    }
    total = passedCount + failedCount;
  }

  if (total === 0 && (passedCount > 0 || failedCount > 0)) {
    total = passedCount + failedCount;
  }

  const rawSummary = passed
    ? `✓ Tests Passed: ${passedCount}/${total} in ${durationMs}ms`
    : `✗ Tests Failed: ${failedCount}/${total} failures in ${durationMs}ms`;

  return {
    runner,
    passed: passed && failedCount === 0,
    total,
    passedCount,
    failedCount,
    durationMs,
    failures,
    rawSummary,
  };
}
