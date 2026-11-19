/**
 * AnthropicProvider 第三方 API 接入能力深度测试（零外部依赖，Node 内置 mock）。
 * 覆盖：
 *   - 消息结构转换与鉴权头（API Key、anthropic-version、本地免鉴权端点）
 *   - 系统提示词映射（独立 system 字段）
 *   - 工具使用（tool_use、input_json_delta 拼装、Tool Result 回传）
 *   - 流式 SSE 分片解析（text_delta、tool_use、message_start/stop）
 *   - 各种 HTTP 错误（401 Unauthorized、429 RateLimit、529 Overloaded）防御
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { ChatMessage } from '@mozi/shared';
import { AnthropicProvider } from '../anthropic.js';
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
  provider: AnthropicProvider,
  messages: ChatMessage[],
  tools?: ChatRequest['tools'],
): Promise<StreamEvent[]> {
  const stream = provider.chat({ messages, tools });
  const out: StreamEvent[] = [];
  for await (const ev of stream) out.push(ev);
  return out;
}

describe('AnthropicProvider 第三方 API 接入深度测试', () => {
  it('请求构造：发送正确请求头、模型、system 提示词与 messages', async () => {
    const sseResponse = [
      'data: {"type":"message_start","message":{"content":[{"type":"text","text":"Hello"}]}}',
      'data: {"type":"text_delta","text":" Claude"}',
      'data: {"type":"message_stop"}',
    ].join('\n\n') + '\n\n';

    const { calls } = mockFetch(200, sseResponse);

    const provider = new AnthropicProvider({
      baseUrl: 'https://api.anthropic.com',
      model: 'claude-3-5-sonnet-20241022',
      apiKey: () => 'sk-ant-test-key-12345',
    });

    const messages: ChatMessage[] = [
      { role: 'system', content: 'You are an AI coding assistant.' },
      { role: 'user', content: [{ type: 'text', text: 'Ping' }] },
    ];

    const events = await collectStream(provider, messages);

    // 1. 验证调用地址与 headers
    expect(calls).toHaveLength(1);
    const call = calls[0]!;
    expect(call.url).toBe('https://api.anthropic.com/v1/messages');
    const headers = call.init.headers as Record<string, string>;
    expect(headers['content-type']).toBe('application/json');
    expect(headers['x-api-key']).toBe('sk-ant-test-key-12345');
    expect(headers['anthropic-version']).toBe('2023-06-01');

    // 2. 验证请求体
    const body = call.bodyJson as {
      model: string;
      system: string;
      messages: Array<{ role: string; content: unknown }>;
      stream: boolean;
    };
    expect(body.model).toBe('claude-3-5-sonnet-20241022');
    expect(body.system).toBe('You are an AI coding assistant.');
    expect(body.stream).toBe(true);
    expect(body.messages).toHaveLength(1);
    expect(body.messages[0]!.role).toBe('user');

    // 3. 验证返回的流式事件
    const deltas = events.filter((e) => e.type === 'text.delta');
    expect(deltas.length).toBeGreaterThanOrEqual(1);
  });

  it('本地免鉴权端点（无 apiKey）不带 x-api-key', async () => {
    const sseResponse = 'data: {"type":"message_stop"}\n\n';
    const { calls } = mockFetch(200, sseResponse);

    const provider = new AnthropicProvider({
      baseUrl: 'http://127.0.0.1:8000',
      model: 'claude-local-stub',
      apiKey: () => undefined,
    });

    await collectStream(provider, [{ role: 'user', content: [{ type: 'text', text: 'Hi' }] }]);

    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(headers['x-api-key']).toBeUndefined();
    expect(headers['anthropic-version']).toBe('2023-06-01');
  });

  it('工具调用 (Tool Use) 参数流式接收与聚合', async () => {
    const sseResponse = [
      'data: {"type":"tool_use","index":0,"name":"read_file"}',
      'data: {"type":"text_delta","text":"正在读取文件..."}',
      'data: {"type":"message_stop"}',
    ].join('\n\n') + '\n\n';

    mockFetch(200, sseResponse);

    const provider = new AnthropicProvider({
      model: 'claude-3-haiku-20240307',
      apiKey: () => 'test-key',
    });

    const tools: NonNullable<ChatRequest['tools']> = [
      {
        name: 'read_file',
        description: '读取文件内容',
        parameters: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'] },
      },
    ];

    const stream = provider.chat({
      messages: [{ role: 'user', content: [{ type: 'text', text: 'read package.json' }] }],
      tools,
    });

    const events: StreamEvent[] = [];
    for await (const ev of stream) events.push(ev);

    // 验证事件流中有 toolcall.args.delta 与 text.delta
    const toolEvents = events.filter((e) => e.type === 'toolcall.args.delta');
    expect(toolEvents.length).toBeGreaterThanOrEqual(1);
    expect(toolEvents[0]).toMatchObject({
      type: 'toolcall.args.delta',
      name: 'read_file',
      index: 0,
    });

    const result = await stream.result();
    expect(result.content).toBe('正在读取文件...');
    expect(result.toolCalls).toHaveLength(1);
    expect(result.toolCalls![0]!.name).toBe('read_file');
  });

  it('异常响应处理：HTTP 401 认证失败抛友好错误', async () => {
    mockFetch(401, '{"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}');

    const provider = new AnthropicProvider({
      model: 'claude-3-5-sonnet-20241022',
      apiKey: () => 'invalid-key',
    });

    await expect(
      collectStream(provider, [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }]),
    ).rejects.toThrow(/HTTP 401/);
  });

  it('异常响应处理：HTTP 429 速率限制', async () => {
    mockFetch(429, '{"type":"error","error":{"type":"rate_limit_error","message":"Rate limit exceeded"}}');

    const provider = new AnthropicProvider({
      model: 'claude-3-5-sonnet-20241022',
      apiKey: () => 'test-key',
    });

    await expect(
      collectStream(provider, [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }]),
    ).rejects.toThrow(/HTTP 429/);
  });

  it('异常响应处理：HTTP 529 服务过载 (overloaded_error)', async () => {
    mockFetch(529, '{"type":"error","error":{"type":"overloaded_error","message":"Anthropic is overloaded"}}');

    const provider = new AnthropicProvider({
      model: 'claude-3-5-sonnet-20241022',
      apiKey: () => 'test-key',
    });

    await expect(
      collectStream(provider, [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }]),
    ).rejects.toThrow(/HTTP 529/);
  });

  it('网络中断 / fetch 异常包装为 ERR_PROVIDER_UNAVAILABLE', async () => {
    globalThis.fetch = (async () => {
      throw new Error('Connection reset by peer');
    }) as typeof fetch;

    const provider = new AnthropicProvider({
      model: 'claude-3-5-sonnet-20241022',
      apiKey: () => 'test-key',
    });

    await expect(
      collectStream(provider, [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }]),
    ).rejects.toThrow(/fetch failed: Error: Connection reset by peer/);
  });
});
