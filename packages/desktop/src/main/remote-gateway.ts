/**
 * 桌面端远程互联服务网关（M4.75 / M14 §14.8 / §14.9）。
 *
 * 职责：
 *   1. 局域网 WebSocket 服务（ws://<lan-ip>:8787），供移动端（iOS / Android / Web）直连。
 *   2. 实现 @mozi/protocol 的 RemoteNode 服务契约：设备配对、Token 认证、鉴权、防重放。
 *   3. 将移动端 invoke 指令路由到桌面 AgentService / SettingsStore / TasksHost。
 *   4. 将桌面端实时事件（LLM 思考流、工具调用、审批通知、状态变化）毫秒级推送到已配对的移动端。
 */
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
  RemoteNode,
  type RemotePush,
  type RemoteTransport,
} from '@mozi/protocol';
import { WebSocket, WebSocketServer } from 'ws';
import type { AgentService } from './agent-service.js';
import type { SettingsStore } from './settings-store.js';
import type { TaskSchedulerHost } from './tasks-host.js';

export interface RemoteGatewayStatus {
  enabled: boolean;
  port: number;
  urls: string[];
  pairingCode: string;
  codeExpiresAt: number;
  devices: DeviceRecord[];
  connectedClients: number;
}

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
  private currentCode = '';
  private codeExpiresAt = 0;
  private port: number;
  private enabled = true;

  constructor(private readonly deps: RemoteGatewayDeps) {
    this.port = deps.port ?? 8787;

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

    // 默认生成一个初始配对码
    this.refreshPairingCode();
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

    return {
      enabled: this.enabled && this.server !== null,
      port: this.port,
      urls,
      pairingCode: this.currentCode,
      codeExpiresAt: this.codeExpiresAt,
      devices: this.registry.list(),
      connectedClients: this.activeNodes.size,
    };
  }

  /** 生成新的 6 位动态配对码 */
  refreshPairingCode(): { code: string; ttlMs: number; expiresAt: number } {
    const { code, ttlMs } = this.pairing.createPairing();
    this.currentCode = code;
    this.codeExpiresAt = Date.now() + ttlMs;
    this.deps.onStateChange?.();
    return { code, ttlMs, expiresAt: this.codeExpiresAt };
  }

  /** 吊销设备 */
  revokeDevice(deviceId: string): boolean {
    const res = this.registry.revoke(deviceId);
    if (res) {
      // 强杀所有已被吊销设备的活动连接
      for (const [ws, node] of this.activeNodes.entries()) {
        if (node.device() === deviceId) {
          ws.close(4001, 'device revoked');
          this.activeNodes.delete(ws);
        }
      }
      this.deps.onStateChange?.();
    }
    return res;
  }

  /** 启动远程服务 */
  async start(): Promise<void> {
    if (this.server) return;
    this.enabled = true;

    return new Promise((resolve, reject) => {
      const server = http.createServer((req, res) => {
        // 轻量 HTTP 路由（健康检查与配对元信息）
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

        if (req.method === 'OPTIONS') {
          res.writeHead(204);
          res.end();
          return;
        }

        if (req.url === '/health') {
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(
            JSON.stringify({
              status: 'ok',
              app: 'Mozi Studio',
              version: '0.1.0',
              activeClients: this.activeNodes.size,
            }),
          );
          return;
        }

        if (req.url === '/pair-info') {
          const status = this.getStatus();
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify(status));
          return;
        }

        res.writeHead(404);
        res.end('Not Found');
      });

      const wss = new WebSocketServer({ server });

      wss.on('connection', (ws: WebSocket, req) => {
        const ip = req.socket.remoteAddress;
        console.log(`[RemoteGateway] 移动端新连接接入: ${ip}`);

        const transport: RemoteTransport = {
          send: (frame: RemotePush) => {
            if (ws.readyState === WebSocket.OPEN) {
              try {
                ws.send(JSON.stringify(frame));
              } catch {}
            }
          },
          close: (code?: number, reason?: string) => {
            try {
              ws.close(code, reason);
            } catch {}
          },
        };

        const node = new RemoteNode({
          registry: this.registry,
          pairing: this.pairing,
          transport,
        });

        // 注册通道处理函数（桥接到 AgentService 与系统宿主）
        this.bindChannels(node);

        this.activeNodes.set(ws, node);
        this.deps.onStateChange?.();

        ws.on('message', async (data) => {
          try {
            const frame = JSON.parse(data.toString()) as RemoteFrame;
            await node.onFrame(frame);
          } catch (err) {
            console.warn('[RemoteGateway] 解析消息帧失败:', err);
          }
        });

        ws.on('close', () => {
          this.activeNodes.delete(ws);
          this.deps.onStateChange?.();
        });

        ws.on('error', (err) => {
          console.warn('[RemoteGateway] WebSocket 异常:', err);
          this.activeNodes.delete(ws);
          this.deps.onStateChange?.();
        });
      });

      server.on('error', (err) => {
        console.error('[RemoteGateway] 服务端异常:', err);
        reject(err);
      });

      server.listen(this.port, '0.0.0.0', () => {
        this.server = server;
        this.wss = wss;
        console.log(`[RemoteGateway] 桌面端互联服务已启动: ws://0.0.0.0:${this.port}`);
        this.deps.onStateChange?.();
        resolve();
      });
    });
  }

  /** 停止服务 */
  async stop(): Promise<void> {
    this.enabled = false;
    for (const [ws] of this.activeNodes.entries()) {
      try {
        ws.close(1000, 'server shutting down');
      } catch {}
    }
    this.activeNodes.clear();

    if (this.wss) {
      await new Promise<void>((resolve) => this.wss?.close(() => resolve()));
      this.wss = null;
    }
    if (this.server) {
      await new Promise<void>((resolve) => this.server?.close(() => resolve()));
      this.server = null;
    }
    this.deps.onStateChange?.();
  }

  /** 广播桌面事件到所有已认证的移动端连接 */
  broadcastEvent(sessionId: string, event: unknown): void {
    for (const node of this.activeNodes.values()) {
      if (node.isAuthenticated()) {
        try {
          node.publishEvent(sessionId, event);
        } catch {}
      }
    }
  }

  /** 广播通道推送到所有已认证的移动端连接 */
  broadcastPush(channel: string, payload: unknown, sessionId?: string): void {
    for (const node of this.activeNodes.values()) {
      if (node.isAuthenticated()) {
        try {
          node.publish(channel, payload, sessionId);
        } catch {}
      }
    }
  }

  /** 绑定各 channel 处理逻辑 */
  private bindChannels(node: RemoteNode): void {
    const { service, settings, tasks } = this.deps;

    // 会话操作
    node.handle('session:list', () => service.list());
    node.handle('session:get', (req: any) => service.list().find((s) => s.id === req?.sessionId) ?? null);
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
      // 如果未传 sessionId，从 pool 中查找持有该 callId 的待审批任务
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
    node.handle('device:rename', (req: any) => ({ ok: this.registry.rename(req.deviceId, req.name) }));
  }
}
