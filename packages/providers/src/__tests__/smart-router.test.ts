import { describe, expect, it, vi } from 'vitest';
import { CostLedger } from '../cost-ledger.js';
import { ProviderRegistry } from '../registry.js';
import { ScriptedProvider } from '../scripted.js';
import {
  SmartModelRouter,
  discoverLocalProviders,
  registerDiscoveredLocalProviders,
} from '../smart-router.js';

describe('Phase 4: SmartModelRouter, Local Discovery & CostLedger', () => {
  it('routes tasks by complexity/modality and degrades under budget pressure', () => {
    const reg = new ProviderRegistry()
      .register(new ScriptedProvider([{ content: 'fast' }], 'fast-model', 'gpt-4o-mini'))
      .register(new ScriptedProvider([{ content: 'bal' }], 'bal-model', 'deepseek-chat'))
      .register(new ScriptedProvider([{ content: 'reason' }], 'reason-model', 'claude-3-5-sonnet'))
      .register(new ScriptedProvider([{ content: 'vis' }], 'vis-model', 'gpt-4o'));

    const router = new SmartModelRouter(reg, {
      tiers: {
        fast: 'fast-model',
        balanced: 'bal-model',
        reasoning: 'reason-model',
        vision: 'vis-model',
      },
      defaultModelId: 'bal-model',
      degradeAtUsd: 1.0,
      hardLimitUsd: 2.0,
    });

    expect(router.route({ prompt: '请列出所有文件大纲', isOutlineOrSearch: true }).modelId).toBe('fast-model');
    expect(router.route({ prompt: '请排查这个竞态死锁根因并重构架构' }).modelId).toBe('reason-model');
    expect(router.route({ prompt: '看下这张截图', hasImages: true }).modelId).toBe('vis-model');
    expect(router.route({ prompt: '给用户模块加一个字段校验' }).modelId).toBe('bal-model');

    // 预算触发降级
    const degraded = router.route({ prompt: '请重构整个架构', spentUsd: 1.2 });
    expect(degraded.degraded).toBe(true);
    expect(degraded.modelId).toBe('fast-model');
    expect(degraded.budgetExceeded).toBe(false);

    const exceeded = router.route({ prompt: '继续执行', spentUsd: 2.5 });
    expect(exceeded.budgetExceeded).toBe(true);
  });

  it('discovers local Ollama and LM Studio models and registers them with zero cost', async () => {
    const mockFetch = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      if (u.includes(':11434/api/tags')) {
        return new Response(JSON.stringify({ models: [{ name: 'qwen2.5-coder:7b' }] }), { status: 200 });
      }
      if (u.includes(':1234/v1/models')) {
        return new Response(JSON.stringify({ data: [{ id: 'deepseek-r1-distill' }] }), { status: 200 });
      }
      return new Response('not found', { status: 404 });
    }) as unknown as typeof fetch;

    const found = await discoverLocalProviders({ fetchImpl: mockFetch });
    expect(found).toHaveLength(2);
    expect(found.map((m) => m.providerId)).toEqual(['ollama:qwen2.5-coder:7b', 'lmstudio:deepseek-r1-distill']);

    const reg = new ProviderRegistry();
    const ids = registerDiscoveredLocalProviders(reg, found);
    expect(ids).toHaveLength(2);
    expect(reg.resolve('qwen2.5-coder:7b').id).toBe('ollama:qwen2.5-coder:7b');
  });

  it('tracks multi-actor session costs and evaluates budget stages', () => {
    const ledger = new CostLedger();
    ledger.record({
      sessionId: 's1',
      actor: 'main',
      phase: 'plan',
      modelId: 'claude-3-5-sonnet',
      usage: { inputTokens: 100_000, outputTokens: 20_000 },
    });
    ledger.record({
      sessionId: 's1',
      actor: 'subagent',
      phase: 'search',
      modelId: 'ollama:qwen2.5-coder:7b',
      usage: { inputTokens: 50_000, outputTokens: 5_000 },
    });

    const summary = ledger.sessionSummary('s1');
    expect(summary.entryCount).toBe(2);
    expect(summary.byActor.subagent).toBe(0);
    expect(summary.totalCostUsd).toBeCloseTo(0.6, 4);
    expect(ledger.evaluateBudget('s1', { warnAtUsd: 0.5, degradeAtUsd: 1.0 }).status).toBe('warn');
    expect(ledger.evaluateBudget('s1', { degradeAtUsd: 0.5, hardLimitUsd: 1.0 }).status).toBe('degrade');
    expect(ledger.evaluateBudget('s1', { hardLimitUsd: 0.5 }).status).toBe('exceeded');
  });
});
