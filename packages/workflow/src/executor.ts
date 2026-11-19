import type {
  StageExecutionResult,
  WorkflowDefinition,
  WorkflowRunResult,
  WorkflowStage,
} from '@mozi/shared';
import { resolveDagExecutionTiers } from './dag.js';

export interface WorkflowStageRunner {
  runStage(
    stage: WorkflowStage,
    context: { workflowId: string; previousOutputs: Record<string, string> }
  ): Promise<{ output: string }>;
  requestApproval?(stage: WorkflowStage): Promise<boolean>;
}

export class WorkflowExecutor {
  constructor(private readonly runner: WorkflowStageRunner) {}

  public async execute(workflow: WorkflowDefinition): Promise<WorkflowRunResult> {
    const start = Date.now();
    const stageResults: Record<string, StageExecutionResult> = {};
    const outputs: Record<string, string> = {};

    const tiers = resolveDagExecutionTiers(workflow.stages);

    for (const tier of tiers) {
      // 每一层的 stages 可并行执行
      const promises = tier.map(async (stage) => {
        const stageStart = Date.now();
        let retries = 0;
        const maxRetries = stage.maxRetries ?? 0;

        // 门禁审批检查
        if (stage.requireApproval && this.runner.requestApproval) {
          const approved = await this.runner.requestApproval(stage);
          if (!approved) {
            stageResults[stage.id] = {
              stageId: stage.id,
              status: 'failed',
              error: 'Stage execution rejected by user approval gate',
              durationMs: Date.now() - stageStart,
              retries: 0,
            };
            return;
          }
        }

        while (true) {
          try {
            const res = await this.runner.runStage(stage, {
              workflowId: workflow.id,
              previousOutputs: { ...outputs },
            });
            outputs[stage.id] = res.output;
            stageResults[stage.id] = {
              stageId: stage.id,
              status: 'completed',
              output: res.output,
              durationMs: Date.now() - stageStart,
              retries,
            };
            break;
          } catch (err: any) {
            if (retries < maxRetries) {
              retries++;
              continue;
            }
            stageResults[stage.id] = {
              stageId: stage.id,
              status: 'failed',
              error: err.message || 'Stage execution failed',
              durationMs: Date.now() - stageStart,
              retries,
            };
            break;
          }
        }
      });

      await Promise.all(promises);

      // 若本层有失败且不是可选阶段，终止后续执行
      const hasFailure = tier.some((s) => stageResults[s.id]?.status === 'failed');
      if (hasFailure) {
        return {
          workflowId: workflow.id,
          status: 'failed',
          stageResults,
          durationMs: Date.now() - start,
        };
      }
    }

    return {
      workflowId: workflow.id,
      status: 'completed',
      stageResults,
      durationMs: Date.now() - start,
    };
  }
}
