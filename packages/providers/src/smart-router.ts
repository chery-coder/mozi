/**
 * 分层智能模型路由与本地模型自动发现（Phase 4）。
 *
 * 按任务意图与复杂度路由至不同档位：
 *   - fast: 搜索、代码大纲、上下文压缩、短查询
 *   - balanced: 常规编码、单文件修改
 *   - reasoning: 架构设计、疑难排查、Code Review、多方案竞速裁决
 *   - vision: 包含截图/图像的多模态输入
 * 支持预算触发自动降级（reasoning -> balanced -> fast）以及 Ollama / LM Studio 本地服务自动探测。
 */
import { OpenAICompatibleProvider } from './openai.js';
import type { ProviderRegistry } from './registry.js';
import type { LLMProvider } from './types.js';

export type ModelTier = 'fast' | 'balanced' | 'reasoning' | 'vision';

export interface RouteSignals {
  prompt: string;
  hasImages?: boolean;
  isCompaction?: boolean;
  isOutlineOrSearch?: boolean;
  isArchitectureOrReview?: boolean;
  isRaceOrSelfHeal?: boolean;
  estimatedContextTokens?: number;
  /** 当前会话已消费金额（USD）；若达到 degradeAtUsd 则自动向低成本档位降级。 */
  spentUsd?: number;
}

export interface SmartRouterConfig {
  /** 各档位绑定的已注册 modelId（允许部分档位省略，自动回退）。 */
  tiers: Partial<Record<ModelTier, string>>;
  /** 默认兜底 modelId。 */
  defaultModelId: string;
  /** 当会话支出达到此阈值（USD）时，自动从高成本档位降级至 balanced/fast。 */
  degradeAtUsd?: number;
  /** 硬性成本上限（USD）；超过时标记 budgetExceeded=true。 */
  hardLimitUsd?: number;
}

export interface RouteDecision {
  requestedTier: ModelTier;
  effectiveTier: ModelTier;
  modelId: string;
  degraded: boolean;
  budgetExceeded: boolean;
  reason: string;
}

const REASONING_KEYWORDS = [
  '架构',
  '重构',
  '排查',
  '根因',
  '竞速',
  'review',
  'architect',
  'refactor',
  'debug',
  'root cause',
  'deadlock',
  'race condition',
  'security',
];

const FAST_KEYWORDS = ['大纲', '列出', '查找', '搜索', 'outline', 'summarize', 'grep', 'find files', 'list'];

const TIER_FALLBACK_ORDER: Record<ModelTier, ModelTier[]> = {
  fast: ['fast', 'balanced', 'reasoning'],
  balanced: ['balanced', 'fast', 'reasoning'],
  reasoning: ['reasoning', 'balanced', 'fast'],
  vision: ['vision', 'balanced', 'reasoning', 'fast'],
};

export class SmartModelRouter {
  constructor(
    private readonly registry: ProviderRegistry,
    private readonly config: SmartRouterConfig,
  ) {}

  public classifyTask(signals: RouteSignals): ModelTier {
    if (signals.hasImages) return 'vision';
    if (signals.isCompaction || signals.isOutlineOrSearch) return 'fast';
    if (signals.isArchitectureOrReview || signals.isRaceOrSelfHeal) return 'reasoning';

    const lower = signals.prompt.toLowerCase();
    if ((signals.estimatedContextTokens ?? 0) > 48_000) return 'reasoning';
    if (REASONING_KEYWORDS.some((kw) => lower.includes(kw))) return 'reasoning';
    if (signals.prompt.length < 160 && FAST_KEYWORDS.some((kw) => lower.includes(kw))) {
      return 'fast';
    }
    return 'balanced';
  }

  private hasProvider(modelId: string | undefined): modelId is string {
    if (!modelId) return false;
    try {
      this.registry.resolve(modelId);
      return true;
    } catch {
      return false;
    }
  }

  public route(signals: RouteSignals): RouteDecision {
    const requestedTier = this.classifyTask(signals);
    const spent = signals.spentUsd ?? 0;
    const budgetExceeded =
      typeof this.config.hardLimitUsd === 'number' && spent >= this.config.hardLimitUsd;
    const shouldDegrade =
      typeof this.config.degradeAtUsd === 'number' && spent >= this.config.degradeAtUsd;

    let targetTier: ModelTier = requestedTier;
    let degraded = false;
    let reason = `classified as ${requestedTier}`;

    if (shouldDegrade && (requestedTier === 'reasoning' || requestedTier === 'balanced')) {
      targetTier = 'fast';
      degraded = true;
      reason = `budget degraded (${spent.toFixed(4)} >= ${this.config.degradeAtUsd} USD)`;
    }

    for (const candidateTier of TIER_FALLBACK_ORDER[targetTier]) {
      const candidateModel = this.config.tiers[candidateTier];
      if (this.hasProvider(candidateModel)) {
        return {
          requestedTier,
          effectiveTier: candidateTier,
          modelId: candidateModel,
          degraded: degraded || candidateTier !== requestedTier,
          budgetExceeded,
          reason:
            candidateTier !== targetTier
              ? `${reason}; fallback ${targetTier} -> ${candidateTier}`
              : reason,
        };
      }
    }

    return {
      requestedTier,
      effectiveTier: targetTier,
      modelId: this.config.defaultModelId,
      degraded: degraded || true,
      budgetExceeded,
      reason: `${reason}; fallback to defaultModelId`,
    };
  }

  public resolveProvider(signals: RouteSignals): { provider: LLMProvider; decision: RouteDecision } {
    const decision = this.route(signals);
    return {
      provider: this.registry.resolve(decision.modelId),
      decision,
    };
  }
}

export interface DiscoveredLocalModel {
  runtime: 'ollama' | 'lmstudio';
  baseUrl: string;
  model: string;
  providerId: string;
}

export interface DiscoverLocalOptions {
  ollamaUrl?: string;
  lmStudioUrl?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/**
 * 探测本机 Ollama (11434) 与 LM Studio (1234) 可用模型，零侵入自动发现。
 */
export async function discoverLocalProviders(
  opts: DiscoverLocalOptions = {},
): Promise<DiscoveredLocalModel[]> {
  const fetchFn = opts.fetchImpl ?? globalThis.fetch;
  const timeoutMs = opts.timeoutMs ?? 1200;
  const ollamaRoot = (opts.ollamaUrl ?? 'http://127.0.0.1:11434').replace(/\/+$/, '');
  const lmStudioRoot = (opts.lmStudioUrl ?? 'http://127.0.0.1:1234').replace(/\/+$/, '');
  const discovered: DiscoveredLocalModel[] = [];

  const fetchJsonWithTimeout = async (url: string): Promise<unknown | null> => {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeoutMs);
    try {
      const res = await fetchFn(url, { signal: ac.signal });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  // 1. Ollama /api/tags
  const ollamaData = (await fetchJsonWithTimeout(`${ollamaRoot}/api/tags`)) as {
    models?: Array<{ name?: string; model?: string }>;
  } | null;
  if (Array.isArray(ollamaData?.models)) {
    for (const m of ollamaData.models) {
      const name = m.name || m.model;
      if (!name) continue;
      discovered.push({
        runtime: 'ollama',
        baseUrl: `${ollamaRoot}/v1`,
        model: name,
        providerId: `ollama:${name}`,
      });
    }
  }

  // 2. LM Studio /v1/models
  const lmData = (await fetchJsonWithTimeout(`${lmStudioRoot}/v1/models`)) as {
    data?: Array<{ id?: string }>;
  } | null;
  if (Array.isArray(lmData?.data)) {
    for (const m of lmData.data) {
      if (!m.id) continue;
      discovered.push({
        runtime: 'lmstudio',
        baseUrl: `${lmStudioRoot}/v1`,
        model: m.id,
        providerId: `lmstudio:${m.id}`,
      });
    }
  }

  return discovered;
}

/** 将探测到的本地模型批量注册为 OpenAICompatibleProvider。 */
export function registerDiscoveredLocalProviders(
  registry: ProviderRegistry,
  models: DiscoveredLocalModel[],
): string[] {
  const registered: string[] = [];
  for (const m of models) {
    const provider = new OpenAICompatibleProvider({
      id: m.providerId,
      baseUrl: m.baseUrl,
      apiKey: () => 'local-no-key',
      model: m.model,
    });
    registry.register(provider);
    registry.alias(m.model, m.providerId);
    registered.push(m.providerId);
  }
  return registered;
}
