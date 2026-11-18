import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AgentEngine } from '../engine/agent-engine.js';
import { SessionStore } from '../session/session-store.js';
import { ContextManager } from '../context/context-manager.js';
import { MemoryStore } from '../memory/store.js';
import { VectorStub } from '../memory/embedding.js';
import { PolicyEngine } from '@mozi/policy';
import { ProviderRegistry, type LLMProvider } from '@mozi/providers';
import { createBuiltinRegistry, Workspace } from '@mozi/tools';
import type { AgentEvent, AssistantMessage } from '@mozi/shared';

let tmp: string;
let wsDir: string;
let sessionDir: string;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mozi-ent-'));
  wsDir = path.join(tmp, 'ws');
  sessionDir = path.join(tmp, 'sessions');
  fs.mkdirSync(wsDir, { recursive: true });
  fs.mkdirSync(sessionDir, { recursive: true });
});

afterEach(() => {
  try {
    fs.rmSync(tmp, { recursive: true, force: true });
  } catch {}
});

function mockProvider(id: string, responseFn?: () => AssistantMessage): LLMProvider {
  return {
    id,
    capabilities: () => ({
      parallelToolCalls: true,
      vision: true,
      reasoning: true,
      maxContextTokens: 128_000,
      streamingToolArgs: true,
      systemPromptAsSeparateField: true,
    }),
    chat: () => {
      const msg: AssistantMessage = responseFn
        ? responseFn()
        : { role: 'assistant', content: `Response from ${id}` };
      return {
        async *[Symbol.asyncIterator]() {
          if (msg.content) yield { type: 'text.delta', text: msg.content };
        },
        result: () => msg,
      };
    },
  };
}

describe('Enterprise Module 1: Trace ID Propagation', () => {
  it('stamps traceId on all yielded and logged events during run()', async () => {
    const providers = new ProviderRegistry();
    providers.register(mockProvider('deepseek-chat'));

    const engine = new AgentEngine({
      providers,
      tools: createBuiltinRegistry(),
      policy: new PolicyEngine(),
      context: new ContextManager({ workspaceRoot: wsDir }),
      sessions: new SessionStore(sessionDir),
      workspace: new Workspace(wsDir),
    });

    const events: AgentEvent[] = [];
    const traceId = 'trace-test-12345';
    for await (const ev of engine.run({ sessionId: 's1', text: 'hello', traceId })) {
      events.push(ev);
    }

    expect(events.length).toBeGreaterThan(0);
    for (const ev of events) {
      expect(ev.traceId).toBe(traceId);
    }
  });
});

describe('Enterprise Module 2: Provider Fallback & Resilience', () => {
  it('falls back to backup provider when primary provider fails', async () => {
    const providers = new ProviderRegistry();
    const failingPrimary: LLMProvider = {
      id: 'primary-model',
      capabilities: () => ({
        parallelToolCalls: true,
        vision: false,
        reasoning: false,
        maxContextTokens: 32000,
        streamingToolArgs: false,
        systemPromptAsSeparateField: false,
      }),
      chat: () => {
        throw new Error('500 Internal Server Error: Primary model down');
      },
    };

    providers.register(failingPrimary);
    providers.register(mockProvider('backup-model', () => ({ role: 'assistant', content: 'Fallback Success' })));
    providers.setFallback('primary-model', 'backup-model');

    const engine = new AgentEngine({
      providers,
      tools: createBuiltinRegistry(),
      policy: new PolicyEngine(),
      context: new ContextManager({ workspaceRoot: wsDir }),
      sessions: new SessionStore(sessionDir),
      workspace: new Workspace(wsDir),
    });

    const events: AgentEvent[] = [];
    for await (const ev of engine.run({
      sessionId: 's2',
      text: 'test fallback',
      overrides: { models: { executor: 'primary-model' } },
    })) {
      events.push(ev);
    }

    console.log('Module 2 Events:', events);
    const completed = events.find((e) => e.type === 'message.completed') as { message: AssistantMessage } | undefined;
    expect(completed?.message.content).toBe('Fallback Success');
  });
});

describe('Enterprise Module 3: RAG Hybrid Search & RRF Fusion', () => {
  it('performs RRF reciprocal rank fusion between vector and BM25 results', async () => {
    const store = new MemoryStore({
      workspace: wsDir,
      userDir: path.join(tmp, 'user'),
      embedding: new VectorStub(64),
    });

    await store.writeSemantic('ORDER-998823: 客户取消了该订单并申请退款');
    await store.writeSemantic('常规退款流程与策略说明');

    const result = await store.hybridRetrieve('ORDER-998823');
    expect(result.hits.length).toBeGreaterThan(0);
    expect(result.hits[0]?.entry.content).toContain('ORDER-998823');
  });
});

describe('Enterprise Module 4: Tool Idempotency Key Control', () => {
  it('caches side-effect tool execution and avoids duplicate execution with same idempotency key', async () => {
    const providers = new ProviderRegistry();
    let callCount = 0;

    const toolProvider: LLMProvider = {
      id: 'tool-model',
      capabilities: () => ({
        parallelToolCalls: false,
        vision: false,
        reasoning: false,
        maxContextTokens: 32000,
        streamingToolArgs: false,
        systemPromptAsSeparateField: false,
      }),
      chat: () => {
        callCount++;
        if (callCount === 1 || callCount === 3) {
          const msg: AssistantMessage = {
            role: 'assistant',
            content: null,
            toolCalls: [
              {
                id: `call-${callCount}`,
                name: 'memory_write',
                arguments: { layer: 'project', type: 'fact', content: 'test idempotency fact' },
                riskLevel: 'write',
                idempotencyKey: 'idem-key-fixed',
              },
            ],
          };
          return {
            async *[Symbol.asyncIterator]() {},
            result: () => msg,
          };
        }
        const msg: AssistantMessage = { role: 'assistant', content: 'Done writing memory' };
        return {
          async *[Symbol.asyncIterator]() {
            yield { type: 'text.delta', text: 'Done writing memory' };
          },
          result: () => msg,
        };
      },
    };

    providers.register(toolProvider);

    let writeCount = 0;
    const memoryAccess = {
      write: (req: { layer: 'user' | 'project'; type: 'fact'; content: string }) => {
        writeCount++;
        return {
          entry: { id: 'mem-1', content: req.content },
          merged: false,
        };
      },
      search: () => [],
      forget: () => true,
    };

    const engine = new AgentEngine({
      providers,
      tools: createBuiltinRegistry(),
      policy: new PolicyEngine(),
      context: new ContextManager({ workspaceRoot: wsDir }),
      sessions: new SessionStore(sessionDir),
      workspace: new Workspace(wsDir),
      memoryAccess,
    });

    // First run: executes memory_write tool
    const events1: AgentEvent[] = [];
    for await (const ev of engine.run({
      sessionId: 's3',
      text: 'write memory',
      overrides: { models: { executor: 'tool-model' } },
    })) {
      events1.push(ev);
    }
    const toolEv1 = events1.filter((e) => e.type === 'tool.completed');
    expect(toolEv1).toHaveLength(1);
    expect(writeCount).toBe(1);

    // Second run with same idempotency key: should serve from idempotency cache without calling write() again
    const events2: AgentEvent[] = [];
    for await (const ev of engine.run({
      sessionId: 's3',
      text: 'write memory again',
      overrides: { models: { executor: 'tool-model' } },
    })) {
      events2.push(ev);
    }
    const toolEv2 = events2.filter((e) => e.type === 'tool.completed');
    expect(toolEv2).toHaveLength(1);
    expect(writeCount).toBe(1); // STILL 1! Idempotency key prevented second execution!
  });
});
