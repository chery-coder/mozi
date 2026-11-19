/**
 * GeminiProvider 第三方 API 接入能力深度测试。
 * 覆盖：
 *   - streamGenerateContent URL 构建与鉴权参数（?key= 传递与免鉴权）
 *   - Gemini contents (user / model) 与 functionDeclarations 转换
 *   - text / functionCall / usageMetadata 流式解析
 *   - 各种 HTTP 错误响应拦截与友好错误包装
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { ChatMessage } from '@mozi/shared';
import { GeminiProvider } from '../gemini.js';
import type { ChatRequest, StreamEvent } from '../types.js';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function mockFetch(
  status: number,
  body: string,
  headers: Record<string, string> = { 'content-type': 'text/event-stream' },
): { calls: Array<{ url: string; init: RequestInit; bodyJson: unknown }> } {
  const calls: Array<{ url: string; init: RequestInit; bodyJson: unknown }> = [];
  globalThis.fetch = (async (input: unknown, init?: RequestInit) => {
    let bodyJson: unknown = null;
    if (init?.body && typeof init.body === 'string') {
      try {
        bodyJson = JSON.parse(init.body);
      } catch {
        bodyJson = init.body;
      }
    }
    calls.push({
      url: String(input),
      init: init ?? ({} as RequestInit),
      bodyJson,
    });
    return new Response(body, { status, headers });
  }) as typeof fetch;
  return { calls };
}

async function collectStream(
  provider: GeminiProvider,
  messages: ChatMessage[],
  tools?: ChatRequest['tools'],
): Promise<StreamEvent[]> {
  const stream = provider.chat({ messages, tools });
  const out: StreamEvent[] = [];
  for await (const ev of stream) out.push(ev);
  return out;
}

describe('GeminiProvider 第三方 API 接入深度测试', () => {
  it('请求构造：正确组装 URL（带模型与 ?key=）、contents 与 generationConfig', async () => {
    const sseResponse = [
      'data: {"candidates":[{"content":{"parts":[{"type":"text","text":"Hello from Gemini"}],"role":"model"}}]}',
      'data: {"candidates":[{"content":{"parts":[{"type":"text","text":"!"}],"role":"model"},"usageMetadata":{"promptTokenCount":10,"candidatesTokenCount":5,"totalTokenCount":15}}]}',
    ].join('\n\n') + '\n\n';

    const { calls } = mockFetch(200, sseResponse);

    const provider = new GeminiProvider({
      baseUrl: 'https://generativelanguage.googleapis.com',
      model: 'gemini-1.5-pro',
      apiKey: () => 'AIzaSyFakeKeyTest123',
    });

    const messages: ChatMessage[] = [
      { role: 'user', content: [{ type: 'text', text: 'Hello' }] },
    ];

    const events = await collectStream(provider, messages);

    // 1. 验证 URL
    expect(calls).toHaveLength(1);
    const call = calls[0]!;
    expect(call.url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-pro:streamGenerateContent?key=AIzaSyFakeKeyTest123',
    );

    // 2. 验证 Body 格式
    const body = call.bodyJson as {
      contents: Array<{ role: string; parts: unknown[] }>;
      generationConfig: { maxOutputTokens: number; temperature: number };
    };
    expect(body.contents).toHaveLength(1);
    expect(body.contents[0]!.role).toBe('user');
    expect(body.generationConfig.temperature).toBe(0);

    // 3. 验证事件流与 TokenUsage 映射
    const textDeltas = events.filter((e) => e.type === 'text.delta');
    expect(textDeltas.map((e) => (e as { text: string }).text).join('')).toBe('Hello from Gemini!');

    const usageEv = events.find((e) => e.type === 'usage') as {
      type: 'usage';
      usage: { inputTokens: number; outputTokens: number; totalTokens: number };
    };
    expect(usageEv).toBeDefined();
    expect(usageEv.usage.inputTokens).toBe(10);
    expect(usageEv.usage.outputTokens).toBe(5);
    expect(usageEv.usage.totalTokens).toBe(15);
  });

  it('本地端点（无 key）URL 不拼接 ?key=', async () => {
    const sseResponse = 'data: {"candidates":[{"content":{"parts":[{"type":"text","text":"ok"}],"role":"model"}}]}\n\n';
    const { calls } = mockFetch(200, sseResponse);

    const provider = new GeminiProvider({
      baseUrl: 'http://127.0.0.1:8080',
      model: 'gemini-flash',
      apiKey: () => undefined,
    });

    await collectStream(provider, [{ role: 'user', content: [{ type: 'text', text: 'test' }] }]);

    expect(calls[0]!.url).toBe('http://127.0.0.1:8080/v1beta/models/gemini-flash:streamGenerateContent');
  });

  it('Function Calling (工具调用) 深度解析与参数还原', async () => {
    const sseResponse = [
      'data: {"candidates":[{"content":{"parts":[{"type":"function_call","functionCall":{"name":"execute_cmd","args":{"command":"pnpm test","timeout":5000}}}],"role":"model"}}]}',
    ].join('\n\n') + '\n\n';

    mockFetch(200, sseResponse);

    const provider = new GeminiProvider({
      model: 'gemini-1.5-pro',
      apiKey: () => 'key',
    });

    const tools: NonNullable<ChatRequest['tools']> = [
      {
        name: 'execute_cmd',
        description: '在沙箱中执行 shell 命令',
        parameters: {
          type: 'object',
          properties: { command: { type: 'string' }, timeout: { type: 'number' } },
          required: ['command'],
        },
      },
    ];

    const stream = provider.chat({
      messages: [{ role: 'user', content: [{ type: 'text', text: 'run tests' }] }],
      tools,
    });

    const events: StreamEvent[] = [];
    for await (const ev of stream) events.push(ev);

    const result = stream.result();
    expect(result.toolCalls).toHaveLength(1);
    expect(result.toolCalls![0]!.name).toBe('execute_cmd');
    expect(result.toolCalls![0]!.arguments).toEqual({
      command: 'pnpm test',
      timeout: 5000,
    });
  });

  it('HTTP 400 参数格式错误拦截', async () => {
    mockFetch(400, '{"error":{"code":400,"message":"Invalid JSON payload received."}}');

    const provider = new GeminiProvider({
      model: 'gemini-1.5-pro',
      apiKey: () => 'key',
    });

    await expect(
      collectStream(provider, [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }]),
    ).rejects.toThrow(/HTTP 400/);
  });

  it('HTTP 403 API Key 无效拦截', async () => {
    mockFetch(403, '{"error":{"code":403,"message":"API key not valid. Please pass a valid API key."}}');

    const provider = new GeminiProvider({
      model: 'gemini-1.5-pro',
      apiKey: () => 'bad-key',
    });

    await expect(
      collectStream(provider, [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }]),
    ).rejects.toThrow(/HTTP 403/);
  });

  it('HTTP 503 服务暂时不可用拦截', async () => {
    mockFetch(503, '{"error":{"code":503,"message":"The model is overloaded. Please try again later."}}');

    const provider = new GeminiProvider({
      model: 'gemini-1.5-pro',
      apiKey: () => 'key',
    });

    await expect(
      collectStream(provider, [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }]),
    ).rejects.toThrow(/HTTP 503/);
  });
});
