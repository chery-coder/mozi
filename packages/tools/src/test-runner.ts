import { executeTests, findAffectedTests } from '@mozi/test-runner';
import type { AgentTool, ToolContext } from './types.js';
import { ok, fail } from './types.js';

export const runTestsTool: AgentTool<{
  command?: string;
  affectedOnly?: boolean;
  changedFiles?: string[];
  timeoutMs?: number;
}> = {
  name: 'run_tests',
  version: '1.0.0',
  description: '执行项目单元测试，并自动提取结构化测试结果与失败断言堆栈（支持 Vitest, Jest, Pytest, Go, Cargo 等）。',
  riskLevel: 'exec',
  parameters: {
    type: 'object',
    properties: {
      command: { type: 'string', description: '测试命令，如 pnpm test 或 pytest。不填时默认 pnpm test' },
      affectedOnly: { type: 'boolean', description: '是否仅运行受代码修改波及的单测文件（提高效率）' },
      changedFiles: {
        type: 'array',
        items: { type: 'string' },
        description: '受影响测试推导用的变更文件列表',
      },
      timeoutMs: { type: 'number', description: '超时毫秒数，默认 60000' },
    },
  },
  async execute(input, ctx: ToolContext) {
    const cwd = ctx.workspace.root;
    let cmd = input.command || 'pnpm test';
    if (input.affectedOnly && input.changedFiles && input.changedFiles.length > 0) {
      const affected = findAffectedTests({
        changedFiles: input.changedFiles,
        workspaceRoot: cwd,
      });
      if (affected.length > 0) {
        cmd = `${cmd} -- ${affected.join(' ')}`;
      }
    }

    const res = await executeTests({
      command: cmd,
      cwd,
      timeoutMs: input.timeoutMs || 60000,
    });

    if (res.passed) {
      const toolRes = ok(`✅ 所有测试通过！\n${res.rawSummary}\n耗时: ${res.durationMs}ms`);
      toolRes.meta = { passed: true, total: res.total, passedCount: res.passedCount };
      return toolRes;
    }

    const failureDetails = res.failures.map((f, i) => {
      let text = `[失败 ${i + 1}] 套件: ${f.testSuite} > 用例: ${f.testCase}\n错误: ${f.errorMessage}`;
      if (f.expected || f.actual) {
        text += `\n期望 (Expected): ${f.expected}\n实际 (Received): ${f.actual}`;
      }
      if (f.stackTrace) {
        text += `\n堆栈:\n${f.stackTrace}`;
      }
      return text;
    });

    const toolRes = fail(
      `❌ 测试未通过！\n${res.rawSummary}\n\n结构化失败详情（请针对以下失败用例进行修复）：\n${failureDetails.join('\n\n')}`,
      'TestFailure'
    );
    toolRes.meta = {
      passed: false,
      total: res.total,
      failedCount: res.failedCount,
      failures: res.failures,
    };
    return toolRes;
  },
};
