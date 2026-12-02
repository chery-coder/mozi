/**
 * 常驻守护进程（Headless Daemon）协议与客户端（Phase 2 / T5.5）。
 *
 * 供 CLI、Desktop（Work with Apps 探针）、VS Code 伴侣扩展统一连接本地守护进程：
 *   - 控制面：localhost HTTP JSON-RPC（Bearer Token 鉴权，状态落盘 ~/.mozi/daemon.json）
 *   - 事件面：SSE `/events` 实时推送引擎事件、会话状态与 IDE 上下文变更
 */
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import type { AgentEvent, PolicyMode } from '@mozi/shared';
import type { SessionState, SessionSummary } from './index.js';

export interface IdeDiagnostic {
  file: string;
  line: number;
  column?: number;
  severity: 'error' | 'warning' | 'info';
  message: string;
  source?: string;
}

export interface IdeContextSnapshot {
  ideName: 'VS Code' | 'Cursor' | 'Xcode' | 'JetBrains' | 'Terminal' | 'Unknown';
  workspaceRoot: string;
  activeFilePath?: string;
  selectedText?: string;
  selectionRange?: {
    startLine: number;
    startCharacter: number;
    endLine: number;
    endCharacter: number;
  };
  diagnostics?: IdeDiagnostic[];
  updatedAt: number;
}

export interface DaemonStateFile {
  pid: number;
  host: string;
  port: number;
  token: string;
  startedAt: string;
  version: string;
  workspaceRoot?: string;
}

export interface DaemonStatus {
  running: boolean;
  pid: number;
  host: string;
  port: number;
  startedAt: string;
  uptimeMs: number;
  activeSessions: number;
  connectedSubscribers: number;
  ideContext?: IdeContextSnapshot;
}

export interface DaemonEventEnvelope {
  kind: 'engine:event' | 'session:status' | 'ide:context' | 'daemon:heartbeat';
  sessionId?: string;
  event?: AgentEvent;
  state?: SessionState;
  ideContext?: IdeContextSnapshot;
  ts: string;
}

export interface DaemonRpcRequest {
  id: string;
  method: string;
  params?: Record<string, unknown>;
}

export interface DaemonRpcResponse<T = unknown> {
  id: string;
  ok: boolean;
  result?: T;
  error?: { code: string; message: string };
}

export function defaultDaemonStatePath(): string {
  return path.join(os.homedir(), '.mozi', 'daemon.json');
}

export function readDaemonState(stateFile = defaultDaemonStatePath()): DaemonStateFile | null {
  try {
    if (!fs.existsSync(stateFile)) return null;
    const raw = fs.readFileSync(stateFile, 'utf8');
    const parsed = JSON.parse(raw) as DaemonStateFile;
    if (!parsed || typeof parsed.port !== 'number' || !parsed.token) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeDaemonState(
  state: DaemonStateFile,
  stateFile = defaultDaemonStatePath(),
): void {
  fs.mkdirSync(path.dirname(stateFile), { recursive: true });
  fs.writeFileSync(stateFile, JSON.stringify(state, null, 2), { encoding: 'utf8', mode: 0o600 });
}

export function clearDaemonState(stateFile = defaultDaemonStatePath()): void {
  try {
    if (fs.existsSync(stateFile)) fs.unlinkSync(stateFile);
  } catch {
    // ignore
  }
}

export interface DaemonClientOptions {
  host?: string;
  port?: number;
  token?: string;
  stateFile?: string;
  timeoutMs?: number;
}

/**
 * 跨客户端复用守护进程客户端（CLI / Desktop / VS Code Extension）。
 */
export class DaemonClient {
  private host: string;
  private port: number;
  private token: string;
  private readonly stateFile: string;
  private readonly timeoutMs: number;

  constructor(opts: DaemonClientOptions = {}) {
    this.stateFile = opts.stateFile ?? defaultDaemonStatePath();
    this.timeoutMs = opts.timeoutMs ?? 15_000;
    const state = opts.port && opts.token ? null : readDaemonState(this.stateFile);
    this.host = opts.host ?? state?.host ?? '127.0.0.1';
    this.port = opts.port ?? state?.port ?? 40880;
    this.token = opts.token ?? state?.token ?? '';
  }

  public reloadFromStateFile(): boolean {
    const state = readDaemonState(this.stateFile);
    if (!state) return false;
    this.host = state.host;
    this.port = state.port;
    this.token = state.token;
    return true;
  }

  public get endpoint(): string {
    return `http://${this.host}:${this.port}`;
  }

  public async call<T = unknown>(
    method: string,
    params?: Record<string, unknown>,
  ): Promise<T> {
    if (!this.token) this.reloadFromStateFile();
    const payload: DaemonRpcRequest = {
      id: `rpc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      method,
      params,
    };
    const body = JSON.stringify(payload);

    return new Promise<T>((resolve, reject) => {
      const req = http.request(
        {
          hostname: this.host,
          port: this.port,
          path: '/rpc',
          method: 'POST',
          timeout: this.timeoutMs,
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(body),
            ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
          },
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (c: Buffer) => chunks.push(c));
          res.on('end', () => {
            const text = Buffer.concat(chunks).toString('utf8');
            if ((res.statusCode ?? 500) >= 400) {
              reject(new Error(`Daemon HTTP ${res.statusCode}: ${text}`));
              return;
            }
            try {
              const parsed = JSON.parse(text) as DaemonRpcResponse<T>;
              if (!parsed.ok) {
                reject(new Error(parsed.error?.message || `RPC ${method} failed`));
                return;
              }
              resolve(parsed.result as T);
            } catch (e) {
              reject(e);
            }
          });
        },
      );
      req.on('timeout', () => {
        req.destroy(new Error(`Daemon RPC timeout (${method})`));
      });
      req.on('error', reject);
      req.write(body);
      req.end();
    });
  }

  public async ping(): Promise<{ ok: boolean; pid: number; version: string }> {
    return this.call('daemon:ping');
  }

  public async status(): Promise<DaemonStatus> {
    return this.call('daemon:status');
  }

  public async shutdown(): Promise<{ ok: boolean }> {
    return this.call('daemon:shutdown');
  }

  public async listSessions(): Promise<SessionSummary[]> {
    return this.call('session:list');
  }

  public async createSession(opts: {
    sessionId?: string;
    workspaceRoot?: string;
    policyMode?: PolicyMode;
  }): Promise<SessionSummary> {
    return this.call('session:create', opts as Record<string, unknown>);
  }

  public async startRun(opts: {
    sessionId: string;
    text: string;
    workspaceRoot?: string;
  }): Promise<{ runId: string; accepted: boolean; error?: string }> {
    return this.call('run:start', opts as Record<string, unknown>);
  }

  public async resolveApproval(opts: {
    sessionId: string;
    callId: string;
    decision: 'allow' | 'deny';
  }): Promise<{ ok: boolean }> {
    return this.call('approval:resolve', opts as Record<string, unknown>);
  }

  public async abortSession(sessionId: string): Promise<{ ok: boolean }> {
    return this.call('engine:abort', { sessionId });
  }

  public async updateIdeContext(context: IdeContextSnapshot): Promise<{ ok: boolean }> {
    return this.call('ide:updateContext', context as unknown as Record<string, unknown>);
  }

  public async getIdeContext(): Promise<IdeContextSnapshot | null> {
    return this.call('ide:getContext');
  }

  /**
   * 订阅守护进程实时 SSE 事件流；返回取消订阅函数。
   */
  public subscribeEvents(
    onEvent: (envelope: DaemonEventEnvelope) => void,
    onError?: (err: Error) => void,
  ): () => void {
    if (!this.token) this.reloadFromStateFile();
    let closed = false;
    let buffer = '';

    const req = http.request(
      {
        hostname: this.host,
        port: this.port,
        path: '/events',
        method: 'GET',
        headers: {
          Accept: 'text/event-stream',
          ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
        },
      },
      (res) => {
        if ((res.statusCode ?? 500) >= 400) {
          onError?.(new Error(`Daemon SSE HTTP ${res.statusCode}`));
          return;
        }
        res.setEncoding('utf8');
        res.on('data', (chunk: string) => {
          if (closed) return;
          buffer += chunk;
          const frames = buffer.split('\n\n');
          buffer = frames.pop() ?? '';
          for (const frame of frames) {
            const dataLine = frame
              .split('\n')
              .filter((l) => l.startsWith('data:'))
              .map((l) => l.slice(5).trim())
              .join('\n');
            if (!dataLine) continue;
            try {
              onEvent(JSON.parse(dataLine) as DaemonEventEnvelope);
            } catch {
              // ignore malformed SSE frame
            }
          }
        });
        res.on('error', (err) => {
          if (!closed) onError?.(err);
        });
      },
    );
    req.on('error', (err) => {
      if (!closed) onError?.(err);
    });
    req.end();

    return () => {
      closed = true;
      req.destroy();
    };
  }
}
