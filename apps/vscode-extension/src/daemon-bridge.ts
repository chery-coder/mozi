import { spawn } from 'node:child_process';
import {
  DaemonClient,
  type DaemonEventEnvelope,
  type DaemonStatus,
  type IdeContextSnapshot,
} from '@mozi/protocol';

export interface DaemonBridgeOptions {
  stateFile?: string;
  host?: string;
  port?: number;
  token?: string;
  heartbeatMs?: number;
}

/**
 * VS Code 扩展与本地 `mozi daemon` 的长连接桥接器：
 * 负责状态文件发现、心跳保活、SSE 事件订阅、IDE 选区/诊断同步与按需拉起守护进程。
 */
export class VscodeDaemonBridge {
  private readonly client: DaemonClient;
  private readonly listeners = new Set<(env: DaemonEventEnvelope) => void>();
  private readonly statusListeners = new Set<(connected: boolean) => void>();
  private unsubscribeSse: (() => void) | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private connected = false;
  private activeSessionId: string | null = null;

  constructor(private readonly opts: DaemonBridgeOptions = {}) {
    this.client = new DaemonClient({
      stateFile: opts.stateFile,
      host: opts.host,
      port: opts.port,
      token: opts.token,
    });
  }

  public get isConnected(): boolean {
    return this.connected;
  }

  public get sessionId(): string | null {
    return this.activeSessionId;
  }

  public onEvent(listener: (env: DaemonEventEnvelope) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public onConnectionChange(listener: (connected: boolean) => void): () => void {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  private setConnected(val: boolean): void {
    if (this.connected === val) return;
    this.connected = val;
    for (const l of this.statusListeners) l(val);
  }

  public async connect(): Promise<boolean> {
    this.client.reloadFromStateFile();
    try {
      await this.client.ping();
      this.setConnected(true);
      this.startSse();
      this.startHeartbeat();
      return true;
    } catch {
      this.setConnected(false);
      return false;
    }
  }

  public startDaemonInBackground(workspaceRoot?: string): void {
    const child = spawn('mozi', ['daemon', 'start', ...(workspaceRoot ? ['--workspace', workspaceRoot] : [])], {
      detached: true,
      stdio: 'ignore',
      shell: process.platform === 'win32',
    });
    child.unref();
  }

  public async getStatus(): Promise<DaemonStatus> {
    return this.client.status();
  }

  public async syncIdeContext(snapshot: IdeContextSnapshot): Promise<boolean> {
    if (!this.connected) {
      const ok = await this.connect();
      if (!ok) return false;
    }
    try {
      await this.client.updateIdeContext(snapshot);
      return true;
    } catch {
      this.setConnected(false);
      return false;
    }
  }

  public async sendPrompt(prompt: string, workspaceRoot?: string): Promise<{ sessionId: string; runId: string }> {
    if (!this.connected) {
      const ok = await this.connect();
      if (!ok) throw new Error('Mozi daemon is not running. Run `mozi daemon start` first.');
    }
    if (!this.activeSessionId) {
      const sess = await this.client.createSession({ workspaceRoot });
      this.activeSessionId = sess.id;
    }
    const res = await this.client.startRun({
      sessionId: this.activeSessionId,
      text: prompt,
      workspaceRoot,
    });
    return { sessionId: this.activeSessionId, runId: res.runId };
  }

  public async resolveApproval(sessionId: string, callId: string, decision: 'allow' | 'deny'): Promise<void> {
    await this.client.resolveApproval({ sessionId, callId, decision });
  }

  public async abort(sessionId?: string): Promise<void> {
    const sid = sessionId ?? this.activeSessionId;
    if (sid) await this.client.abortSession(sid);
  }

  private startSse(): void {
    if (this.unsubscribeSse) {
      this.unsubscribeSse();
      this.unsubscribeSse = null;
    }
    this.unsubscribeSse = this.client.subscribeEvents(
      (env) => {
        for (const l of this.listeners) l(env);
      },
      () => {
        this.setConnected(false);
      },
    );
  }

  private startHeartbeat(): void {
    if (this.heartbeatTimer) return;
    const interval = this.opts.heartbeatMs ?? 15_000;
    this.heartbeatTimer = setInterval(() => {
      void this.client
        .ping()
        .then(() => this.setConnected(true))
        .catch(() => this.setConnected(false));
    }, interval);
    this.heartbeatTimer.unref?.();
  }

  public dispose(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.unsubscribeSse) {
      this.unsubscribeSse();
      this.unsubscribeSse = null;
    }
    this.listeners.clear();
    this.statusListeners.clear();
  }
}
