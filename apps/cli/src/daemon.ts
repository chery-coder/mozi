import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as http from 'node:http';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  type CreatedEngine,
  InteractiveApprovalGateway,
  SessionStore,
  createEngineAsync,
  loadWorkspaceWorkflows,
} from '@mozi/core';
import {
  DaemonClient,
  type DaemonEventEnvelope,
  type DaemonRpcRequest,
  type DaemonRpcResponse,
  type DaemonStatus,
  type IdeContextSnapshot,
  type SessionState,
  type SessionSummary,
  clearDaemonState,
  defaultDaemonStatePath,
  readDaemonState,
  writeDaemonState,
} from '@mozi/protocol';
import { OpenAICompatibleProvider, ProviderRegistry, ScriptedProvider } from '@mozi/providers';
import type { PolicyMode } from '@mozi/shared';
import type { Command } from 'commander';

export interface MoziDaemonOptions {
  host?: string;
  port?: number;
  sessionDir?: string;
  workspaceRoot?: string;
  stateFile?: string;
  token?: string;
  policyMode?: PolicyMode;
  providers?: ProviderRegistry;
}

interface ManagedSession {
  summary: SessionSummary;
  workspaceRoot: string;
  created: CreatedEngine;
}

function buildDefaultProviders(): ProviderRegistry {
  const reg = new ProviderRegistry();
  const base = process.env.MOZI_BASE_URL;
  const key = process.env.MOZI_API_KEY;
  const model = process.env.MOZI_MODEL ?? 'deepseek-chat';
  if (base && key) {
    const provider = new OpenAICompatibleProvider({ baseUrl: base, apiKey: () => key, model });
    reg.register(provider);
    reg.alias('executor', model);
    reg.alias(model, model);
    reg.alias('deepseek-chat', model);
    return reg;
  }
  const demo = new ScriptedProvider(
    [{ content: 'Mozi Daemon 就绪（未检测到 MOZI_BASE_URL / MOZI_API_KEY，当前为离线演示模型）。' }],
    'demo',
    model,
  );
  reg.register(demo);
  reg.alias('executor', 'demo');
  reg.alias(model, 'demo');
  reg.alias('deepseek-chat', 'demo');
  return reg;
}

/**
 * Mozi 常驻守护进程（Headless Daemon）：
 * 统一承载会话池、审批流、IDE 实时上下文与事件扇出，供 CLI / Desktop / VS Code 共享。
 */
export class MoziDaemonServer {
  private readonly host: string;
  private readonly requestedPort: number;
  private readonly sessionDir: string;
  private readonly defaultWorkspace: string;
  private readonly stateFile: string;
  private readonly token: string;
  private readonly policyMode: PolicyMode;
  private readonly providers: ProviderRegistry;

  private server: http.Server | null = null;
  private boundPort = 0;
  private startedAt = '';
  private startedMs = 0;
  private ideContext: IdeContextSnapshot | undefined;
  private readonly sessions = new Map<string, ManagedSession>();
  private readonly subscribers = new Set<http.ServerResponse>();

  constructor(opts: MoziDaemonOptions = {}) {
    this.host = opts.host ?? '127.0.0.1';
    this.requestedPort = opts.port ?? 40880;
    this.sessionDir = opts.sessionDir ?? path.join(os.homedir(), '.mozi', 'sessions');
    this.defaultWorkspace = opts.workspaceRoot ?? process.cwd();
    this.stateFile = opts.stateFile ?? defaultDaemonStatePath();
    this.token = opts.token ?? crypto.randomBytes(24).toString('hex');
    this.policyMode = opts.policyMode ?? 'auto';
    this.providers = opts.providers ?? buildDefaultProviders();
    fs.mkdirSync(this.sessionDir, { recursive: true });
  }

  public get port(): number {
    return this.boundPort;
  }

  public get authToken(): string {
    return this.token;
  }

  public async start(): Promise<{ host: string; port: number; token: string }> {
    if (this.server) {
      return { host: this.host, port: this.boundPort, token: this.token };
    }
    this.startedMs = Date.now();
    this.startedAt = new Date(this.startedMs).toISOString();

    this.server = http.createServer((req, res) => {
      void this.handleHttp(req, res);
    });

    await new Promise<void>((resolve, reject) => {
      this.server!.once('error', reject);
      this.server!.listen(this.requestedPort, this.host, () => {
        const addr = this.server!.address();
        this.boundPort = typeof addr === 'object' && addr ? addr.port : this.requestedPort;
        resolve();
      });
    });

    writeDaemonState(
      {
        pid: process.pid,
        host: this.host,
        port: this.boundPort,
        token: this.token,
        startedAt: this.startedAt,
        version: '0.1.0',
        workspaceRoot: this.defaultWorkspace,
      },
      this.stateFile,
    );

    return { host: this.host, port: this.boundPort, token: this.token };
  }

  public async stop(): Promise<void> {
    for (const sub of this.subscribers) {
      try {
        sub.end();
      } catch {
        // ignore
      }
    }
    this.subscribers.clear();

    for (const managed of this.sessions.values()) {
      managed.created.engine.abort(managed.summary.id, 'daemon_shutdown');
      await managed.created.dispose();
    }
    this.sessions.clear();

    if (this.server) {
      await new Promise<void>((resolve) => this.server!.close(() => resolve()));
      this.server = null;
    }
    clearDaemonState(this.stateFile);
  }

  private broadcast(envelope: DaemonEventEnvelope): void {
    const frame = `data: ${JSON.stringify(envelope)}\n\n`;
    for (const res of [...this.subscribers]) {
      try {
        res.write(frame);
      } catch {
        this.subscribers.delete(res);
      }
    }
  }

  private isAuthorized(req: http.IncomingMessage): boolean {
    const auth = req.headers.authorization ?? '';
    return auth === `Bearer ${this.token}`;
  }

  private async handleHttp(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    if (!this.isAuthorized(req)) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'Unauthorized daemon request' }));
      return;
    }

    if (req.method === 'GET' && req.url === '/events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      });
      res.write(
        `data: ${JSON.stringify({ kind: 'daemon:heartbeat', ts: new Date().toISOString() } satisfies DaemonEventEnvelope)}\n\n`,
      );
      this.subscribers.add(res);
      req.on('close', () => {
        this.subscribers.delete(res);
      });
      return;
    }

    if (req.method === 'POST' && req.url === '/rpc') {
      const chunks: Buffer[] = [];
      for await (const chunk of req) {
        chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
      }
      let rpcReq: DaemonRpcRequest;
      try {
        rpcReq = JSON.parse(Buffer.concat(chunks).toString('utf8')) as DaemonRpcRequest;
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ id: '', ok: false, error: { code: 'BAD_JSON', message: 'Invalid JSON' } }));
        return;
      }

      try {
        const result = await this.dispatchRpc(rpcReq.method, rpcReq.params ?? {});
        const reply: DaemonRpcResponse = { id: rpcReq.id, ok: true, result };
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(reply));
      } catch (err) {
        const reply: DaemonRpcResponse = {
          id: rpcReq.id,
          ok: false,
          error: {
            code: 'RPC_ERROR',
            message: err instanceof Error ? err.message : String(err),
          },
        };
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(reply));
      }
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'Not found' }));
  }

  private async ensureSession(
    sessionId?: string,
    workspaceRoot?: string,
    policyMode?: PolicyMode,
  ): Promise<ManagedSession> {
    const sid = sessionId || `daemon-${Date.now().toString(36)}`;
    const existing = this.sessions.get(sid);
    if (existing) return existing;

    const ws = workspaceRoot || this.ideContext?.workspaceRoot || this.defaultWorkspace;
    const approval = new InteractiveApprovalGateway();
    const created = await createEngineAsync({
      sessionDir: this.sessionDir,
      workspaceRoot: ws,
      providers: this.providers,
      approval,
      policyMode: policyMode ?? this.policyMode,
      onEvent: (event) => {
        if (event.type === 'tool.approval.required' || event.type === 'subagent.approval.required') {
          this.setSessionState(sid, 'pending_approval');
        }
        this.broadcast({
          kind: 'engine:event',
          sessionId: sid,
          event,
          ts: new Date().toISOString(),
        });
      },
    });

    const summary: SessionSummary = {
      id: sid,
      workspace: ws,
      project: path.basename(ws),
      state: 'idle',
      updatedAt: new Date().toISOString(),
    };
    const managed: ManagedSession = { summary, workspaceRoot: ws, created };
    this.sessions.set(sid, managed);
    return managed;
  }

  private setSessionState(sessionId: string, state: SessionState): void {
    const managed = this.sessions.get(sessionId);
    if (!managed) return;
    managed.summary.state = state;
    managed.summary.updatedAt = new Date().toISOString();
    this.broadcast({
      kind: 'session:status',
      sessionId,
      state,
      ts: managed.summary.updatedAt,
    });
  }

  private async dispatchRpc(method: string, params: Record<string, unknown>): Promise<unknown> {
    switch (method) {
      case 'daemon:ping':
        return { ok: true, pid: process.pid, version: '0.1.0' };

      case 'daemon:status': {
        const status: DaemonStatus = {
          running: true,
          pid: process.pid,
          host: this.host,
          port: this.boundPort,
          startedAt: this.startedAt,
          uptimeMs: Date.now() - this.startedMs,
          activeSessions: this.sessions.size,
          connectedSubscribers: this.subscribers.size,
          ...(this.ideContext ? { ideContext: this.ideContext } : {}),
        };
        return status;
      }

      case 'daemon:shutdown':
        setTimeout(() => {
          void this.stop();
        }, 50);
        return { ok: true };

      case 'session:list': {
        const disk = new SessionStore(this.sessionDir).list();
        const byId = new Map<string, SessionSummary>();
        for (const d of disk) {
          byId.set(d.id, {
            id: d.id,
            model: d.model,
            updatedAt: d.updatedAt,
            state: 'idle',
          });
        }
        for (const m of this.sessions.values()) {
          byId.set(m.summary.id, { ...m.summary });
        }
        return [...byId.values()];
      }

      case 'session:create': {
        const managed = await this.ensureSession(
          typeof params.sessionId === 'string' ? params.sessionId : undefined,
          typeof params.workspaceRoot === 'string' ? params.workspaceRoot : undefined,
          typeof params.policyMode === 'string' ? (params.policyMode as PolicyMode) : undefined,
        );
        return { ...managed.summary };
      }

      case 'run:start': {
        const sid = typeof params.sessionId === 'string' ? params.sessionId : `daemon-${Date.now().toString(36)}`;
        const text = typeof params.text === 'string' ? params.text : '';
        if (!text.trim()) throw new Error('Prompt text is required');
        const managed = await this.ensureSession(
          sid,
          typeof params.workspaceRoot === 'string' ? params.workspaceRoot : undefined,
        );

        // 若 IDE 上报了激活文件，自动注入活跃文件路径以触发对应 .mozi/rules
        if (this.ideContext?.activeFilePath) {
          const rel = path.relative(managed.workspaceRoot, this.ideContext.activeFilePath).replace(/\\/g, '/');
          if (rel && !rel.startsWith('..')) {
            managed.created.engine.noteActiveFile(sid, rel);
          }
        }

        const runId = `run_${Date.now().toString(36)}`;
        this.setSessionState(sid, 'running');
        void (async () => {
          try {
            for await (const ev of managed.created.engine.run({ sessionId: sid, text })) {
              if (ev.type === 'tool.approval.required' || ev.type === 'tool.approval.resolved') {
                // 已由 onEvent 宿主出口实时发出，避免重复广播
                continue;
              }
              this.broadcast({
                kind: 'engine:event',
                sessionId: sid,
                event: ev,
                ts: new Date().toISOString(),
              });
            }
            this.setSessionState(sid, 'completed');
          } catch (err) {
            this.setSessionState(sid, 'failed');
            this.broadcast({
              kind: 'engine:event',
              sessionId: sid,
              event: {
                type: 'error',
                error: {
                  code: 'ERR_DAEMON_RUN',
                  message: err instanceof Error ? err.message : String(err),
                  recoverable: true,
                },
                recoverable: true,
                ts: new Date().toISOString(),
              },
              ts: new Date().toISOString(),
            });
          }
        })();
        return { runId, accepted: true };
      }

      case 'approval:resolve': {
        const sid = String(params.sessionId ?? '');
        const callId = String(params.callId ?? '');
        const decision = params.decision === 'allow' ? 'allow' : 'deny';
        const managed = this.sessions.get(sid);
        if (!managed) throw new Error(`Session not active: ${sid}`);
        managed.created.engine.resolveApproval(sid, callId, decision);
        this.setSessionState(sid, 'running');
        return { ok: true };
      }

      case 'engine:abort': {
        const sid = String(params.sessionId ?? '');
        const managed = this.sessions.get(sid);
        if (managed) {
          managed.created.engine.abort(sid, 'user_abort');
          this.setSessionState(sid, 'idle');
        }
        return { ok: true };
      }

      case 'ide:updateContext': {
        const ctx = params as unknown as IdeContextSnapshot;
        this.ideContext = {
          ideName: ctx.ideName ?? 'Unknown',
          workspaceRoot: ctx.workspaceRoot ?? this.defaultWorkspace,
          ...(ctx.activeFilePath ? { activeFilePath: ctx.activeFilePath } : {}),
          ...(ctx.selectedText !== undefined ? { selectedText: ctx.selectedText } : {}),
          ...(ctx.selectionRange ? { selectionRange: ctx.selectionRange } : {}),
          ...(ctx.diagnostics ? { diagnostics: ctx.diagnostics } : {}),
          updatedAt: ctx.updatedAt ?? Date.now(),
        };
        this.broadcast({
          kind: 'ide:context',
          ideContext: this.ideContext,
          ts: new Date().toISOString(),
        });
        return { ok: true };
      }

      case 'ide:getContext':
        return this.ideContext ?? null;

      case 'skills:list': {
        const managed = await this.ensureSession('__meta__', typeof params.workspaceRoot === 'string' ? params.workspaceRoot : undefined);
        return managed.created.skills.getSkills();
      }

      case 'workflows:list': {
        const ws = typeof params.workspaceRoot === 'string' ? params.workspaceRoot : this.defaultWorkspace;
        return loadWorkspaceWorkflows(ws);
      }

      default:
        throw new Error(`Unknown daemon RPC method: ${method}`);
    }
  }
}

export function registerDaemonCommands(program: Command): void {
  const daemon = program.command('daemon').description('管理 Mozi 常驻后台守护进程（供 CLI / Desktop / VS Code 共享会话）');

  daemon
    .command('start')
    .description('启动常驻守护进程')
    .option('--port <n>', '监听端口', '40880')
    .option('--host <ip>', '监听地址', '127.0.0.1')
    .option('--workspace <dir>', '默认工作区路径', process.cwd())
    .action(async (opts: { port: string; host: string; workspace: string }) => {
      const server = new MoziDaemonServer({
        host: opts.host,
        port: Number(opts.port),
        workspaceRoot: opts.workspace,
      });
      const info = await server.start();
      console.log(`[mozi daemon] 已启动 http://${info.host}:${info.port} (pid=${process.pid})`);
      console.log(`[mozi daemon] 状态文件: ${defaultDaemonStatePath()}`);

      const cleanup = async (): Promise<void> => {
        await server.stop();
        process.exit(0);
      };
      process.on('SIGINT', () => void cleanup());
      process.on('SIGTERM', () => void cleanup());
    });

  daemon
    .command('status')
    .description('查询本地守护进程运行状态')
    .action(async () => {
      const state = readDaemonState();
      if (!state) {
        console.log('[mozi daemon] 未运行（未发现状态文件）。');
        return;
      }
      const client = new DaemonClient();
      try {
        const st = await client.status();
        console.log(
          `[mozi daemon] 运行中 pid=${st.pid} addr=http://${st.host}:${st.port} sessions=${st.activeSessions} subscribers=${st.connectedSubscribers}`,
        );
        if (st.ideContext) {
          console.log(
            `  IDE 上下文: ${st.ideContext.ideName} | ${st.ideContext.activeFilePath ?? st.ideContext.workspaceRoot}`,
          );
        }
      } catch (err) {
        console.error(`[mozi daemon] 状态文件存在但连接失败: ${err instanceof Error ? err.message : String(err)}`);
        process.exitCode = 1;
      }
    });

  daemon
    .command('stop')
    .description('停止正在运行的守护进程')
    .action(async () => {
      const client = new DaemonClient();
      try {
        await client.shutdown();
        console.log('[mozi daemon] 已发送停止指令。');
      } catch (err) {
        console.error(`[mozi daemon] 停止失败: ${err instanceof Error ? err.message : String(err)}`);
        process.exitCode = 1;
      }
    });
}
