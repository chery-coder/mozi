import { describe, it, expect } from 'vitest';
import { resolveDagExecutionTiers } from '../dag.js';
import { WorkflowExecutor } from '../executor.js';
import { SpeculativeRacer } from '../speculative.js';

describe('DAG Workflow Engine & Speculative Racing', () => {
  it('resolves DAG execution tiers correctly with dependencies', () => {
    const stages = [
      { id: 'review', name: 'Review', prompt: 'review code', dependsOn: ['code', 'test'] },
      { id: 'plan', name: 'Plan', prompt: 'plan architecture' },
      { id: 'code', name: 'Code', prompt: 'write code', dependsOn: ['plan'] },
      { id: 'test', name: 'Test', prompt: 'write tests', dependsOn: ['plan'] },
    ];

    const tiers = resolveDagExecutionTiers(stages);
    expect(tiers.length).toBe(3);
    // Tier 0: plan
    expect(tiers[0]?.map((s) => s.id)).toEqual(['plan']);
    // Tier 1: code, test
    expect(tiers[1]?.map((s) => s.id).sort()).toEqual(['code', 'test']);
    // Tier 2: review
    expect(tiers[2]?.map((s) => s.id)).toEqual(['review']);
  });

  it('detects cyclic dependencies in workflow', () => {
    const cycleStages = [
      { id: 'a', name: 'A', prompt: '', dependsOn: ['b'] },
      { id: 'b', name: 'B', prompt: '', dependsOn: ['a'] },
    ];
    expect(() => resolveDagExecutionTiers(cycleStages)).toThrow('Cyclic dependency detected');
  });

  it('executes multi-tier pipeline and carries previous outputs', async () => {
    const runner = {
      async runStage(stage: any, ctx: any) {
        if (stage.id === 'plan') {
          return { output: 'Architecture: Microkernel' };
        }
        if (stage.id === 'code') {
          expect(ctx.previousOutputs.plan).toBe('Architecture: Microkernel');
          return { output: 'Code: Completed' };
        }
        return { output: 'Done' };
      },
    };

    const executor = new WorkflowExecutor(runner);
    const result = await executor.execute({
      id: 'pipeline-1',
      name: 'Test Pipeline',
      stages: [
        { id: 'plan', name: 'Plan', prompt: 'plan' },
        { id: 'code', name: 'Code', prompt: 'code', dependsOn: ['plan'] },
      ],
    });

    expect(result.status).toBe('completed');
    expect(result.stageResults.plan?.status).toBe('completed');
    expect(result.stageResults.code?.status).toBe('completed');
  });

  it('speculative racer picks candidate with highest pass rate', async () => {
    const racer = new SpeculativeRacer({
      async executeCandidate(c) {
        if (c.id === 'fast-path') return { passRate: 0.6, comment: 'quick solution' };
        if (c.id === 'robust-path') return { passRate: 1.0, coverage: 95, comment: 'fully verified' };
        return { passRate: 0.2, comment: 'failed' };
      },
    });

    const res = await racer.race([
      { id: 'fast-path', strategyName: 'Fast', branchName: 'mozi/fast', prompt: '' },
      { id: 'robust-path', strategyName: 'Robust', branchName: 'mozi/robust', prompt: '' },
    ]);

    expect(res.winnerCandidateId).toBe('robust-path');
    expect(res.winnerBranch).toBe('mozi/robust');
    expect(res.scores['robust-path']?.passRate).toBe(1.0);
  });
});
