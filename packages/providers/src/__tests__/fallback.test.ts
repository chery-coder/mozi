import { describe, expect, it } from 'vitest';
import { ProviderRegistry } from '../registry.js';
import type { LLMProvider, LLMStream } from '../types.js';

describe('Provider Fallback & Resilience', () => {
  it('supports setFallback and getFallback mapping', () => {
    const registry = new ProviderRegistry();
    registry.setFallback('primary-model', 'backup-model');

    expect(registry.getFallback('primary-model')).toBe('backup-model');
    expect(registry.getFallback('unknown-model')).toBeUndefined();
  });

  it('resolves alias for fallback mapping', () => {
    const registry = new ProviderRegistry();
    registry.alias('gpt-4o', 'openai/gpt-4o');
    registry.setFallback('openai/gpt-4o', 'deepseek/deepseek-chat');

    expect(registry.getFallback('gpt-4o')).toBe('deepseek/deepseek-chat');
  });
});
