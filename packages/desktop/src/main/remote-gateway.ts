/**
 * 桌面端远程互联服务网关（M4.75 / M14 §14.8 / §14.9）。
 *
 * 职责：
 *   1. 局域网 WebSocket 服务（ws://<lan-ip>:8787），供移动端在同一 Wi-Fi 直连。
 *   2. 跨网络/异地访问中继隧道（Relay Tunnel）：桌面端主动连入中继，手机在外部 4G/5G 随时接入。
 *   3. 自定义公网/穿透地址支持（Cloudflare Tunnel / frp / Tailscale / DDNS）。
 *   4. 实现 @mozi/protocol 的 RemoteNode 服务契约：设备配对、Token 认证、鉴权、防重放。
 *   5. 将移动端 invoke 指令路由到桌面 AgentService / SettingsStore / TasksHost。
 *   6. 将桌面端实时事件（LLM 思考流、工具调用、审批通知、状态变化）毫秒级推送到所有连接的移动端。
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {
  type DeviceRecord,
  DeviceRegistry,
  type DeviceRegistryIO,
  PAIRING_TTL_MS,
  PairingService,
  type RemoteFrame,
  type RemoteGatewayStatus,
  RemoteNode,
  type RemotePush,
  type RemoteTransport,
} from '@mozi/protocol';
import { WebSocket, WebSocketServer } from 'ws';
import type { AgentService } from './agent-service.js';
import type { SettingsStore } from './settings-store.js';
import type { TaskSchedulerHost } from './tasks-host.js';

export type { RemoteGatewayStatus };

export interface RemoteGatewayDeps {
  service: AgentService;
  settings: SettingsStore;
  tasks?: TaskSchedulerHost;
  userDataDir: string;
  port?: number;
  onStateChange?: () => void;
}

export function getLocalIpAddresses(): string[] {
  const interfaces = os.networkInterfaces();
  const addrs: string[] = [];
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] ?? []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        addrs.push(iface.address);
      }
    }
  }
  return addrs;
}

export class RemoteGatewayServer {
  private server: http.Server | null = null;
  private wss: WebSocketServer | null = null;
  private readonly registry: DeviceRegistry;
  private readonly pairing: PairingService;
  private readonly activeNodes = new Map<WebSocket, RemoteNode>();
  private readonly relayNodes = new Map<string, RemoteNode>();
  private currentCode = '';
  private codeExpiresAt = 0;
  private port: number;
  private enabled = true;

  // 跨网/外网配置
  public readonly nodeId: string;
  private mode: 'lan' | 'relay' | 'custom' = 'lan';
  private relayUrl = '';
  private relaySecret = '';
  private customUrl = '';
  private relayWs: WebSocket | null = null;
  private relayConnected = false;
  private relayReconnectTimer: NodeJS.Timeout | null = null;

  constructor(private readonly deps: RemoteGatewayDeps) {
    this.port = deps.port ?? 8787;

    // 确定稳定的节点 ID
    const nodeHash = createHash('sha256')
      .update(os.hostname() + deps.userDataDir)
      .digest('hex')
      .slice(0, 8);
    this.nodeId = `mozi_${nodeHash}`;

    // 持久化设备注册表
    const devicesFile = path.join(deps.userDataDir, 'devices.json');
    const io: DeviceRegistryIO = {
      load: () => {
        try {
          if (fs.existsSync(devicesFile)) {
            return JSON.parse(fs.readFileSync(devicesFile, 'utf8')) as DeviceRecord[];
          }
        } catch {}
        return [];
      },
      save: (records) => {
        try {
          fs.mkdirSync(path.dirname(devicesFile), { recursive: true });
          fs.writeFileSync(devicesFile, JSON.stringify(records, null, 2), 'utf8');
        } catch (e) {
          console.error('[RemoteGateway] 保存 devices.json 失败:', e);
        }
      },
    };

    this.registry = new DeviceRegistry(io);
    this.pairing = new PairingService('desktop-node');

    // 加载持久化远程互联配置
    this.loadConfig();

    // 默认生成一个初始配对码
    this.refreshPairingCode();
  }

  private loadConfig(): void {
    const cfgFile = path.join(this.deps.userDataDir, 'remote-config.json');
    try {
      if (fs.existsSync(cfgFile)) {
        const data = JSON.parse(fs.readFileSync(cfgFile, 'utf8'));
        if (data.mode) this.mode = data.mode;
        if (data.relayUrl) this.relayUrl = data.relayUrl;
        if (data.relaySecret) this.relaySecret = data.relaySecret;
        if (data.customUrl) this.customUrl = data.customUrl;
      }
    } catch {}
  }

  private saveConfig(): void {
    const cfgFile = path.join(this.deps.userDataDir, 'remote-config.json');
    try {
      fs.mkdirSync(path.dirname(cfgFile), { recursive: true });
      fs.writeFileSync(
        cfgFile,
        JSON.stringify(
          {
            mode: this.mode,
            relayUrl: this.relayUrl,
            relaySecret: this.relaySecret,
            customUrl: this.customUrl,
            nodeId: this.nodeId,
          },
          null,
          2,
        ),
        'utf8',
      );
    } catch {}
  }

  /** 获取网关状态与地址 */
  getStatus(): RemoteGatewayStatus {
    // 检查配对码是否过期
    if (Date.now() >= this.codeExpiresAt) {
      this.refreshPairingCode();
    }

    const ips = getLocalIpAddresses();
    const urls = [
      `ws://localhost:${this.port}`,
      ...ips.map((ip) => `ws://${ip}:${this.port}`),
    ];

    let activeUrl = urls[0] ?? `ws://localhost:${this.port}`;
    if (this.mode === 'relay' && this.relayUrl) {
      activeUrl = `${this.relayUrl.replace(/\/$/, '')}/node/${this.nodeId}`;
    } else if (this.mode === 'custom' && this.customUrl) {
      activeUrl = this.customUrl;
    } else if (ips.length > 0) {
      activeUrl = `ws://${ips[0]}:${this.port}`;
    }

    return {
      enabled: this.enabled && this.server !== null,
      port: this.port,
      urls,
      pairingCode: this.currentCode,
      codeExpiresAt: this.codeExpiresAt,
      devices: this.registry.list(),
      connectedClients: this.activeNodes.size + this.relayNodes.size,
      nodeId: this.nodeId,
      mode: this.mode,
      relayUrl: this.relayUrl,
      relayConnected: this.relayConnected,
      customUrl: this.customUrl,
      activeUrl,
    };
  }

  /** 生成新的 6 位动态配对码 */
  refreshPairingCode(): { code: string; ttlMs: number; expiresAt: number } {
    const { code, ttlMs } = this.pairing.createPairing();
    this.currentCode = code;
    this.codeExpiresAt = Date.now() + ttlMs;
    this.notifyState();
    return { code, ttlMs, expiresAt: this.codeExpiresAt };
  }

  /** 切换互联模式 (lan | relay | custom) */
  setMode(mode: 'lan' | 'relay' | 'custom'): RemoteGatewayStatus {
    this.mode = mode;
    this.saveConfig();
    if (mode === 'relay') {
      this.connectRelay();
    } else {
      this.disconnectRelay();
    }
    this.notifyState();
    return this.getStatus();
  }

  /** 配置中继服务器 */
  setRelayConfig(relayUrl: string, secret?: string): RemoteGatewayStatus {
    this.relayUrl = relayUrl.trim();
    if (secret !== undefined) this.relaySecret = secret.trim();
    this.saveConfig();
    if (this.mode === 'relay') {
      this.connectRelay();
    }
    this.notifyState();
    return this.getStatus();
  }

  /** 配置自定义公网/穿透地址 */
  setCustomUrl(customUrl: string): RemoteGatewayStatus {
    this.customUrl = customUrl.trim();
    this.saveConfig();
    this.notifyState();
    return this.getStatus();
  }

  /** 启动本地网关 */
  async start(): Promise<void> {
    if (this.server) return;

    return new Promise((resolve, reject) => {
      this.server = http.createServer((req, res) => {
        const url = new URL(req.url ?? '/', `http://${req.headers.host || 'localhost'}`);
        if (url.pathname === '/healthz' || url.pathname === '/health') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              ok: true,
              nodeId: this.nodeId,
              mode: this.mode,
              relayConnected: this.relayConnected,
              devices: this.registry.list().length,
              clients: this.activeNodes.size + this.relayNodes.size,
            }),
          );
          return;
        }

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            name: 'Mozi Remote Gateway',
            version: '1.0.0',
            nodeId: this.nodeId,
            status: 'running',
          }),
        );
      });

      this.wss = new WebSocketServer({ server: this.server });

      this.wss.on('connection', (ws: WebSocket, req: http.IncomingMessage) => {
        this.handleClientConnection(ws, req);
      });

      this.server.on('error', (err) => {
        console.error('[RemoteGateway] 服务启动失败:', err);
        reject(err);
      });

      this.server.listen(this.port, '0.0.0.0', () => {
        console.log(`[RemoteGateway] 远程网关已监听在端口 ${this.port}`);
        // 若开启了中继模式，主动连接中继服务
        if (this.mode === 'relay') {
          this.connectRelay();
        }
        this.notifyState();
        resolve();
      });
    });
  }

  /** 连接至中继服务器（出站长连接，穿越 NAT） */
  connectRelay(): void {
    if (!this.relayUrl || !this.enabled) return;

    if (this.relayReconnectTimer) {
      clearTimeout(this.relayReconnectTimer);
      this.relayReconnectTimer = null;
    }

    if (this.relayWs) {
      try {
        this.relayWs.close();
      } catch {}
      this.relayWs = null;
    }

    const wsUrl = `${this.relayUrl.replace(/\/$/, '')}/tunnel?nodeId=${encodeURIComponent(
      this.nodeId,
    )}${this.relaySecret ? `&secret=${encodeURIComponent(this.relaySecret)}` : ''}`;

    try {
      this.relayWs = new WebSocket(wsUrl);

      this.relayWs.on('open', () => {
        this.relayConnected = true;
        console.log(`[RemoteGateway] 已成功建立中继隧道: ${wsUrl}`);
        this.notifyState();
      });

      this.relayWs.on('message', (raw) => {
        try {
          const msg = JSON.parse(String(raw)) as {
            t: string;
            channelId?: string;
            data?: unknown;
          };

          if (msg.t === 'open' && msg.channelId) {
            const channelId = msg.channelId;
            const transport: RemoteTransport = {
              send: (frame: RemotePush) => {
                if (this.relayWs?.readyState === WebSocket.OPEN) {
                  this.relayWs.send(
                    JSON.stringify({
                      t: 'data',
                      channelId,
                      data: frame,
                    }),
                  );
                }
              },
              close: () => {
                if (this.relayWs?.readyState === WebSocket.OPEN) {
                  this.relayWs.send(JSON.stringify({ t: 'close', channelId }));
                }
              },
            };

            const node = new RemoteNode({
              registry: this.registry,
              pairing: this.pairing,
              transport,
            });

            this.bindChannels(node);
            this.relayNodes.set(channelId, node);
            this.notifyState();
          } else if (msg.t === 'data' && msg.channelId) {
            const node = this.relayNodes.get(msg.channelId);
            if (node) {
              const frame = typeof msg.data === 'string' ? JSON.parse(msg.data) : msg.data;
              node.onFrame(frame as RemoteFrame);
            }
          } else if (msg.t === 'close' && msg.channelId) {
            this.relayNodes.delete(msg.channelId);
            this.notifyState();
          }
        } catch (e) {
          console.error('[RemoteGateway] 处理中继帧异常:', e);
        }
      });

      this.relayWs.on('close', () => {
        this.relayConnected = false;
        this.relayNodes.clear();
        this.notifyState();
        if (this.mode === 'relay' && this.enabled) {
          this.relayReconnectTimer = setTimeout(() => this.connectRelay(), 5000);
        }
      });

      this.relayWs.on('error', () => {
        try {
          this.relayWs?.close();
        } catch {}
      });
    } catch (e) {
      console.error('[RemoteGateway] 发起中继连接失败:', e);
      if (this.mode === 'relay' && this.enabled) {
        this.relayReconnectTimer = setTimeout(() => this.connectRelay(), 5000);
      }
    }
  }

  disconnectRelay(): void {
    if (this.relayReconnectTimer) {
      clearTimeout(this.relayReconnectTimer);
      this.relayReconnectTimer = null;
    }
    if (this.relayWs) {
      try {
        this.relayWs.close();
      } catch {}
      this.relayWs = null;
    }
    this.relayConnected = false;
    this.relayNodes.clear();
  }

  /** 关闭本地网关与中继隧道 */
  async stop(): Promise<void> {
    this.disconnectRelay();

    return new Promise((resolve) => {
      for (const [ws] of this.activeNodes.entries()) {
        try {
          ws.close();
        } catch {}
      }
      this.activeNodes.clear();

      if (this.wss) {
        try {
          this.wss.close();
        } catch {}
        this.wss = null;
      }

      if (this.server) {
        this.server.close(() => {
          this.server = null;
          this.notifyState();
          resolve();
        });
      } else {
        this.notifyState();
        resolve();
      }
    });
  }

  /** 启停开关切换 */
  async toggle(enabled: boolean): Promise<RemoteGatewayStatus> {
    this.enabled = enabled;
    if (enabled) {
      await this.start();
    } else {
      await this.stop();
    }
    return this.getStatus();
  }

  /** 吊销指定移动设备 */
  revokeDevice(deviceId: string): boolean {
    const ok = this.registry.revoke(deviceId);
    if (ok) {
      this.notifyState();
    }
    return ok;
  }

  /** 广播实时 Agent 思考与工具事件 */
  broadcastEvent(event: any): void {
    const payload = event?.event ?? event;
    const sessionId = event?.sessionId;
    this.broadcastToAll('engine:event', payload, sessionId);
  }

  /** 广播会话状态变化 */
  broadcastStatus(status: { sessionId: string; state: any; usage?: any }): void {
    this.broadcastToAll('session:status', status, status.sessionId);
  }

  private broadcastToAll(channel: string, payload: unknown, sessionId?: string): void {
    for (const node of this.activeNodes.values()) {
      try {
        node.publish(channel, payload, sessionId);
      } catch {}
    }
    for (const node of this.relayNodes.values()) {
      try {
        node.publish(channel, payload, sessionId);
      } catch {}
    }
  }

  private handleClientConnection(ws: WebSocket, _req: http.IncomingMessage): void {
    const transport: RemoteTransport = {
      send: (frame: RemotePush) => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify(frame));
        }
      },
      close: () => {
        ws.close();
      },
    };

    const node = new RemoteNode({
      registry: this.registry,
      pairing: this.pairing,
      transport,
    });

    this.bindChannels(node);
    this.activeNodes.set(ws, node);
    this.notifyState();

    ws.on('message', (data: WebSocket.RawData) => {
      try {
        const frame = JSON.parse(String(data)) as RemoteFrame;
        node.onFrame(frame);
      } catch (err) {
        console.error('[RemoteGateway] 解析移动端消息帧失败:', err);
      }
    });

    ws.on('close', () => {
      this.activeNodes.delete(ws);
      this.notifyState();
    });

    ws.on('error', (err) => {
      console.warn('[RemoteGateway] 移动端连接异常:', err);
      this.activeNodes.delete(ws);
      this.notifyState();
    });
  }

  private notifyState(): void {
    this.deps.onStateChange?.();
  }

  /** 绑定各 channel 处理逻辑 */
  private bindChannels(node: RemoteNode): void {
    const { service, settings, tasks } = this.deps;

    // 会话操作
    node.handle('session:list', () => service.list());
    node.handle(
      'session:get',
      (req: any) => service.list().find((s) => s.id === req?.sessionId) ?? null,
    );
    node.handle('session:create', async (req: any) => {
      const summary = await service.create(req);
      return { ok: true, sessionId: summary.id, summary };
    });
    node.handle('session:resume', async (req: any) => {
      const summary = await service.resume(req?.sessionId);
      if (summary) {
        service.replayEvents(req.sessionId);
        return { ok: true, sessionId: summary.id, summary };
      }
      return { ok: false, error: 'Session not found' };
    });

    // 执行任务
    node.handle('run:start', (req: any) => {
      return service.start(req);
    });

    // 审批决断
    node.handle('approval:resolve', (req: any) => {
      let sessionId = req.sessionId;
      if (!sessionId) {
        for (const s of service.list()) {
          const entry = (service as any).pool?.get(s.id);
          if (entry?.pendingApprovals?.some((p: any) => p.callId === req.callId)) {
            sessionId = s.id;
            break;
          }
        }
      }
      return service.resolveApproval({
        sessionId,
        callId: req.callId,
        decision: req.decision,
        onceForSession: req.onceForSession,
      });
    });

    // 终止执行
    node.handle('engine:abort', (req: any) => service.abort(req));

    // 配置与状态
    node.handle('config:get', () => ({ ok: true, config: settings.getAll() }));

    // 定时任务
    node.handle('task:list', () => tasks?.list() ?? []);
    node.handle('schedule:list', () => tasks?.list() ?? []);
    node.handle('task:run', (req: any) => tasks?.runNow(req?.id));
    node.handle('schedule:runNow', (req: any) => tasks?.runNow(req?.id));
    node.handle('task:enable', (req: any) => tasks?.toggle(req?.id));
    node.handle('task:disable', (req: any) => tasks?.toggle(req?.id));
    node.handle('schedule:toggle', (req: any) => tasks?.toggle(req?.id));

    // 设备管理
    node.handle('device:list', () => this.registry.list());
    node.handle('device:revoke', (req: any) => ({ ok: this.registry.revoke(req.deviceId) }));
    node.handle('device:rename', (req: any) => ({
      ok: this.registry.rename(req.deviceId, req.name),
    }));
  }
}
