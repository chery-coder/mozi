export interface TestFailureAssertion {
  testSuite: string;
  testCase: string;
  errorMessage: string;
  stackTrace: string;
  expected?: string;
  actual?: string;
  sourceLocation?: { file: string; line: number };
}

export type SupportedRunner = 'vitest' | 'jest' | 'pytest' | 'go' | 'cargo' | 'generic';

export interface TestRunResult {
  runner: SupportedRunner;
  passed: boolean;
  total: number;
  passedCount: number;
  failedCount: number;
  durationMs: number;
  failures: TestFailureAssertion[];
  rawSummary: string;
}

export interface AffectedTestOptions {
  changedFiles: string[];
  workspaceRoot: string;
  testFilePatterns?: string[];
}
