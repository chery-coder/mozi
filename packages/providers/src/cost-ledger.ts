import type { TokenUsage } from '@mozi/shared';

export type CostActor = 'main' | 'subagent' | 'race' | 'workflow' | 'eval';

export interface ModelPricePerMillion {
  inputUsd: number;
  outputUsd: number;
}

export interface CostLedgerEntry {
  timestamp: number;
  sessionId: string;
  actor: CostActor;
  phase: string;
  modelId: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

export interface SessionCostSummary {
  sessionId: string;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalCostUsd: number;
  byActor: Record<CostActor, number>;
  byModel: Record<string, { inputTokens: number; outputTokens: number; costUsd: number }>;
  entryCount: number;
}

export interface BudgetEvaluation {
  status: 'ok' | 'warn' | 'degrade' | 'exceeded';
  spentUsd: number;
  limitUsd?: number;
  ratio?: number;
}

const DEFAULT_PRICING: Record<string, ModelPricePerMillion> = {
  'deepseek-chat': { inputUsd: 0.27, outputUsd: 1.1 },
  'deepseek-reasoner': { inputUsd: 0.55, outputUsd: 2.19 },
  'gpt-4o': { inputUsd: 2.5, outputUsd: 10.0 },
  'gpt-4o-mini': { inputUsd: 0.15, outputUsd: 0.6 },
  'claude-3-5-sonnet': { inputUsd: 3.0, outputUsd: 15.0 },
  'gemini-2.5-flash': { inputUsd: 0.15, outputUsd: 0.6 },
};

/**
 * 细粒度成本账本：按会话、执行角色（主循环 / 子智能体 / 竞速分支 / 工作流）与模型维度归集 Token 与美元开销。
 */
export class CostLedger {
  private readonly entries: CostLedgerEntry[] = [];
  private readonly pricing: Record<string, ModelPricePerMillion>;

  constructor(customPricing: Record<string, ModelPricePerMillion> = {}) {
    this.pricing = { ...DEFAULT_PRICING, ...customPricing };
  }

  public setModelPrice(modelId: string, price: ModelPricePerMillion): void {
    this.pricing[modelId] = price;
  }

  public estimateCost(modelId: string, usage: Pick<TokenUsage, 'inputTokens' | 'outputTokens'>): number {
    if (modelId.startsWith('ollama:') || modelId.startsWith('lmstudio:')) return 0;
    const exact = this.pricing[modelId];
    const matched =
      exact ??
      Object.entries(this.pricing).find(([key]) => modelId.toLowerCase().includes(key.toLowerCase()))?.[1] ??
      { inputUsd: 1.0, outputUsd: 3.0 };
    return (
      (usage.inputTokens / 1_000_000) * matched.inputUsd +
      (usage.outputTokens / 1_000_000) * matched.outputUsd
    );
  }

  public record(input: {
    sessionId: string;
    actor: CostActor;
    phase: string;
    modelId: string;
    usage: Pick<TokenUsage, 'inputTokens' | 'outputTokens'>;
  }): CostLedgerEntry {
    const costUsd = this.estimateCost(input.modelId, input.usage);
    const entry: CostLedgerEntry = {
      timestamp: Date.now(),
      sessionId: input.sessionId,
      actor: input.actor,
      phase: input.phase,
      modelId: input.modelId,
      inputTokens: input.usage.inputTokens,
      outputTokens: input.usage.outputTokens,
      costUsd,
    };
    this.entries.push(entry);
    return entry;
  }

  public sessionSummary(sessionId: string): SessionCostSummary {
    const byActor: Record<CostActor, number> = {
      main: 0,
      subagent: 0,
      race: 0,
      workflow: 0,
      eval: 0,
    };
    const byModel: Record<string, { inputTokens: number; outputTokens: number; costUsd: number }> = {};
    let totalInputTokens = 0;
    let totalOutputTokens = 0;
    let totalCostUsd = 0;
    let entryCount = 0;

    for (const e of this.entries) {
      if (e.sessionId !== sessionId) continue;
      entryCount++;
      totalInputTokens += e.inputTokens;
      totalOutputTokens += e.outputTokens;
      totalCostUsd += e.costUsd;
      byActor[e.actor] += e.costUsd;
      const cur = byModel[e.modelId] ?? { inputTokens: 0, outputTokens: 0, costUsd: 0 };
      cur.inputTokens += e.inputTokens;
      cur.outputTokens += e.outputTokens;
      cur.costUsd += e.costUsd;
      byModel[e.modelId] = cur;
    }

    return {
      sessionId,
      totalInputTokens,
      totalOutputTokens,
      totalCostUsd,
      byActor,
      byModel,
      entryCount,
    };
  }

  public evaluateBudget(
    sessionId: string,
    limits: { warnAtUsd?: number; degradeAtUsd?: number; hardLimitUsd?: number },
  ): BudgetEvaluation {
    const spentUsd = this.sessionSummary(sessionId).totalCostUsd;
    if (typeof limits.hardLimitUsd === 'number' && spentUsd >= limits.hardLimitUsd) {
      return { status: 'exceeded', spentUsd, limitUsd: limits.hardLimitUsd, ratio: spentUsd / Math.max(1e-9, limits.hardLimitUsd) };
    }
    if (typeof limits.degradeAtUsd === 'number' && spentUsd >= limits.degradeAtUsd) {
      return { status: 'degrade', spentUsd, limitUsd: limits.degradeAtUsd, ratio: spentUsd / Math.max(1e-9, limits.degradeAtUsd) };
    }
    if (typeof limits.warnAtUsd === 'number' && spentUsd >= limits.warnAtUsd) {
      return { status: 'warn', spentUsd, limitUsd: limits.warnAtUsd, ratio: spentUsd / Math.max(1e-9, limits.warnAtUsd) };
    }
    return { status: 'ok', spentUsd };
  }

  public allEntries(): CostLedgerEntry[] {
    return [...this.entries];
  }
}
