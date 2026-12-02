import type { AgentTool, ToolContext } from './types.js';
import { fail, ok } from './types.js';

export const runWorkflowTool: AgentTool<{
  action?: 'run' | 'list';
  workflowId?: string;
  definitionJson?: string;
}> = {
  name: 'run_workflow',
  version: '1.0.0',
  description:
    '列出或执行声明式 DAG 工作流（从 .mozi/workflows/*.yaml 加载或传入 JSON 定义），按拓扑分层并发调度阶段并支持审批门禁与重试。',
  riskLevel: 'meta',
  parameters: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: ['run', 'list'], description: '操作类型：list 列出工作流，run 执行工作流（默认 run）' },
      workflowId: { type: 'string', description: '工作区 .mozi/workflows 下的工作流 ID' },
      definitionJson: { type: 'string', description: '内联 JSON 格式的 WorkflowDefinition' },
    },
  },
  async execute(input, ctx: ToolContext) {
    if (!ctx.workflow) {
      return fail('工作流执行器未挂载到当前引擎上下文。', 'WorkflowUnavailable');
    }
    if (input.action === 'list') {
      const list = ctx.workflow.listWorkflows();
      if (list.length === 0) {
        return ok('当前工作区 .mozi/workflows 目录下暂无已定义的工作流。');
      }
      const lines = list.map((w) => `- ${w.id} (${w.name}, ${w.stageCount} stages)${w.description ? `: ${w.description}` : ''}`);
      return ok(`已发现 ${list.length} 个工作流：\n${lines.join('\n')}`);
    }

    if (!input.workflowId && !input.definitionJson) {
      return fail('请提供 workflowId 或 definitionJson 参数。', 'InvalidInput');
    }
    const result = await ctx.workflow.runWorkflow({
      workflowId: input.workflowId,
      definitionJson: input.definitionJson,
    });
    const res =
      result.status === 'completed'
        ? ok(`✅ 工作流 ${result.workflowId} 执行完成（${result.durationMs}ms）\n${result.summary}`)
        : fail(`❌ 工作流 ${result.workflowId} 执行状态：${result.status}（${result.durationMs}ms）\n${result.summary}`, 'WorkflowFailed');
    res.meta = { workflowId: result.workflowId, status: result.status, durationMs: result.durationMs };
    return res;
  },
};

export const raceSolutionsTool: AgentTool<{
  candidates: Array<{ id: string; strategyName: string; prompt: string }>;
  testCommand?: string;
  applyWinner?: boolean;
}> = {
  name: 'race_solutions',
  version: '1.0.0',
  description:
    '在隔离的 Git Worktree 中并发运行多个候选实现方案，按测试通过率自动裁决胜出方案，并可选将胜出变更应用回主工作区。',
  riskLevel: 'exec',
  parameters: {
    type: 'object',
    properties: {
      candidates: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            strategyName: { type: 'string' },
            prompt: { type: 'string' },
          },
          required: ['id', 'strategyName', 'prompt'],
        },
        description: '参与竞速的候选方案列表（建议 2~3 个）',
      },
      testCommand: { type: 'string', description: '用于裁决的测试命令（默认 pnpm test）' },
      applyWinner: { type: 'boolean', description: '是否将优胜分支改动 cherry-pick --no-commit 到当前工作区（默认 false）' },
    },
    required: ['candidates'],
  },
  async execute(input, ctx: ToolContext) {
    if (!ctx.workflow) {
      return fail('投机竞速调度器未挂载到当前引擎上下文。', 'WorkflowUnavailable');
    }
    if (!Array.isArray(input.candidates) || input.candidates.length === 0) {
      return fail('candidates 不能为空。', 'InvalidInput');
    }
    const result = await ctx.workflow.raceSolutions({
      candidates: input.candidates,
      testCommand: input.testCommand,
      applyWinner: input.applyWinner,
    });
    const res = ok(
      `🏆 投机竞速完成：胜出方案 ${result.winnerCandidateId}（分支 ${result.winnerBranch}，已应用: ${result.appliedWinner ? '是' : '否'}）\n${result.summary}`,
    );
    res.meta = {
      winnerCandidateId: result.winnerCandidateId,
      winnerBranch: result.winnerBranch,
      appliedWinner: result.appliedWinner,
    };
    return res;
  },
};
