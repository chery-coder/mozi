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
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { loadWorkspaceWorkflows } from '@mozi/core';
import {
  type AuditQueryRequest,
  type DevicePermissions,
  type DeviceRecord,
  DeviceRegistry,
  type DeviceRegistryIO,
  type McpAddRequest,
  PAIRING_TTL_MS,
  type PartialApplyRequest,
  PairingService,
  type RemoteFrame,
  type RemoteGatewayStatus,
  RemoteNode,
  type RemotePush,
  type RemoteTransport,
  type ScheduleCreateRequest,
} from '@mozi/protocol';
import type { PolicyMode } from '@mozi/shared';
import { WebSocket, WebSocketServer } from 'ws';
import type { AgentService } from './agent-service.js';
import { CanvasService } from './canvas-service.js';
import type { DiffReviewService } from './diff-service.js';
import type { McpManager } from './mcp-manager.js';
import type { SettingsStore } from './settings-store.js';
import { listSkills } from './skill-scanner.js';
import type { TaskSchedulerHost } from './tasks-host.js';
import { VoiceCompanionService } from './voice-service.js';

const execFileAsync = promisify(execFile);

export type { RemoteGatewayStatus };

export interface RemoteGatewayDeps {
  service: AgentService;
  settings: SettingsStore;
  diff?: DiffReviewService;
  mcp?: McpManager;
  canvas?: CanvasService;
  voice?: VoiceCompanionService;
  tasks?: TaskSchedulerHost;
  userDataDir: string;
  port?: number;
  onStateChange?: () => void;
}

const VIRTUAL_IFACE_RE =
  /(mihomo|clash|sing-box|v2ray|tun\d*|tap|vmware|vmnet|vethernet|wsl|hyper-v|virtualbox|vbox|docker|br-|virbr|loopback)/i;

function isPrivateLanIp(ip: string): boolean {
  if (ip.startsWith('192.168.') || ip.startsWith('10.')) return true;
  if (ip.startsWith('172.')) {
    const second = Number(ip.split('.')[1]);
    return second >= 16 && second <= 31;
  }
  return false;
}

function isExcludedFakeOrLinkLocal(ip: string): boolean {
  if (ip.startsWith('169.254.')) return true;
  if (ip.startsWith('198.18.') || ip.startsWith('198.19.')) return true;
  return false;
}

/**
 * 对本机非回环 IPv4 网卡按手机可达性排序，并过滤 Mihomo/Clash 虚构地址（198.18.0.0/15）与链路本地地址。
 * 优先级：物理局域网（非虚拟网卡的 RFC1918）> Tailscale/CGNAT（100.64.0.0/10）> 其他 > 虚拟桥接网卡。
 */
export function rankLocalIpAddresses(interfaces: NodeJS.Dict<os.NetworkInterfaceInfo[]>): string[] {
  const candidates: Array<{ address: string; score: number }> = [];
  for (const name of Object.keys(interfaces)) {
    const isVirtual = VIRTUAL_IFACE_RE.test(name);
    for (const iface of interfaces[name] ?? []) {
      if (iface.family !== 'IPv4' || iface.internal) continue;
      if (isExcludedFakeOrLinkLocal(iface.address)) continue;
      let score = 50;
      if (!isVirtual && isPrivateLanIp(iface.address)) {
        score = 0;
      } else if (iface.address.startsWith('100.') && !isVirtual) {
        score = 20;
      } else if (/tailscale/i.test(name)) {
        score = 25;
      } else if (isVirtual) {
        score = 80;
      }
      candidates.push({ address: iface.address, score });
    }
  }
  candidates.sort((a, b) => a.score - b.score);
  return [...new Set(candidates.map((c) => c.address))];
}

export function getLocalIpAddresses(): string[] {
  return rankLocalIpAddresses(os.networkInterfaces());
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
  private readonly canvasService: CanvasService;
  private readonly voiceService: VoiceCompanionService;

  constructor(private readonly deps: RemoteGatewayDeps) {
    this.port = deps.port ?? 8787;
    this.canvasService = deps.canvas ?? new CanvasService({ storageDir: path.join(deps.userDataDir, 'canvas') });
    this.voiceService =
      deps.voice ??
      new VoiceCompanionService({
        resolveConfig: () => {
          const providers = deps.settings.listProviders();
          const openaiLike = providers.find(
            (p) =>
              p.hasApiKey &&
              p.baseUrl &&
              (!p.apiFormat || p.apiFormat === 'openai' || p.apiFormat === 'openai-responses'),
          );
          if (!openaiLike) return {};
          return {
            baseUrl: openaiLike.baseUrl,
            apiKey: deps.settings.getApiKey(openaiLike.id),
          };
        },
      });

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

  private listenOnce(port: number): Promise<void> {
    return new Promise((resolve, reject) => {
      const srv = http.createServer((req, res) => {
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

      const wss = new WebSocketServer({ server: srv });
      // ws 会把底层 http.Server 的 error 事件同步转发到 wss；必须注册监听避免触发主进程 Uncaught Exception 弹窗。
      wss.on('error', () => {
        /* 由下方 srv error 统一处理 */
      });

      const onBootError = (err: Error) => {
        srv.removeListener('listening', onListening);
        try {
          wss.close();
        } catch {}
        try {
          srv.close();
        } catch {}
        this.wss = null;
        this.server = null;
        reject(err);
      };

      const onListening = () => {
        srv.removeListener('error', onBootError);
        srv.on('error', (err) => {
          console.error('[RemoteGateway] 运行期错误:', err);
        });
        wss.on('connection', (ws: WebSocket, req: http.IncomingMessage) => {
          this.handleClientConnection(ws, req);
        });
        this.server = srv;
        this.wss = wss;
        this.port = port;
        console.log(`[RemoteGateway] 远程网关已监听在端口 ${this.port}`);
        if (this.mode === 'relay') {
          this.connectRelay();
        }
        this.notifyState();
        resolve();
      };

      srv.once('error', onBootError);
      srv.once('listening', onListening);
      srv.listen(port, '0.0.0.0');
    });
  }

  /** 启动本地网关（端口被占用时顺延尝试最多 10 个端口） */
  async start(): Promise<void> {
    if (this.server) return;

    const MAX_PORT_ATTEMPTS = 10;
    const basePort = this.port;
    for (let attempt = 0; attempt < MAX_PORT_ATTEMPTS; attempt++) {
      const candidate = basePort + attempt;
      try {
        await this.listenOnce(candidate);
        return;
      } catch (err) {
        const code = (err as NodeJS.ErrnoException | null)?.code;
        if (code === 'EADDRINUSE' && attempt < MAX_PORT_ATTEMPTS - 1) {
          console.warn(`[RemoteGateway] 端口 ${candidate} 已被占用，尝试下一端口 ${candidate + 1}`);
          continue;
        }
        console.error('[RemoteGateway] 服务启动失败:', err);
        throw err;
      }
    }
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
      const summary = await service.create(req ?? {});
      return { ok: true, sessionId: summary.id, summary };
    });
    node.handle('session:delete', async (req: any) => {
      const sid = req?.sessionId;
      if (!sid) return { ok: false, error: 'sessionId required' };
      return service.delete(sid);
    });
    node.handle('session:fork', async (req: any) => {
      const sid = req?.sessionId;
      if (!sid) return { ok: false, error: 'sessionId required' };
      const summary = await service.fork(sid, req?.atEventIndex);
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
    node.handle('session:setWorkspace', async (req: any) => {
      const sid = String(req?.sessionId ?? '');
      const ws = String(req?.workspaceRoot ?? '').trim();
      if (!sid || !ws) return { ok: false, error: 'sessionId and workspaceRoot are required' };
      return service.setWorkspace(sid, ws);
    });

    // 执行任务（注入当前设置中的策略模式，保持与桌面 IpcBridge 一致）
    node.handle('run:start', (req: any) => {
      const overrides = {
        ...(req?.overrides ?? {}),
        policy: req?.overrides?.policy ?? {
          mode: settings.policyMode(),
          rules: [...settings.sessionAllowRules(req?.sessionId), ...settings.policyRules()],
        },
      };
      return service.start({ ...req, overrides });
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

    // 配置、模型与安全策略（脱敏，密钥永不出主进程）
    node.handle('config:get', () => ({
      ok: true,
      config: settings.getAll(),
      providers: settings.listProviders(),
      policyMode: settings.policyMode(),
    }));
    node.handle('config:listProviders', () => settings.listProviders());
    node.handle('config:setModel', (req: any) => {
      const model = String(req?.defaultModel ?? req?.model ?? '').trim();
      if (!model) return { ok: false, error: 'model is required' };
      settings.applyPatch({ defaultModel: model });
      return { ok: true, defaultModel: model };
    });
    node.handle('config:set', (req: any) => {
      const patch = (req?.patch ?? req ?? {}) as Record<string, unknown>;
      if (
        patch.policyMode === 'readonly' ||
        patch.policyMode === 'auto' ||
        patch.policyMode === 'full-auto'
      ) {
        settings.setPolicyMode(patch.policyMode as PolicyMode);
      }
      if (typeof patch.defaultModel === 'string' && patch.defaultModel.trim()) {
        settings.applyPatch({ defaultModel: patch.defaultModel.trim() });
      }
      return {
        ok: true,
        policyMode: settings.policyMode(),
        providers: settings.listProviders(),
      };
    });

    // ── Canvas 画板同步（与桌面 IpcBridge 共享同一 CanvasService）──
    node.handle('canvas:get', (req: any) => this.canvasService.get(String(req?.sessionId ?? '')));
    node.handle('canvas:update', (req: any) => {
      const doc = this.canvasService.update(
        String(req?.sessionId ?? ''),
        String(req?.content ?? ''),
        req?.patchDescription ?? 'Mobile Edit',
        { title: req?.title, language: req?.language },
      );
      this.broadcastToAll('canvas:updated', doc, doc.sessionId);
      return doc;
    });
    node.handle('canvas:applyAction', (req: any) => {
      const sid = String(req?.sessionId ?? '');
      const doc = this.canvasService.get(sid);
      const actionMap: Record<string, string> = {
        refactor: '请仅重构以下 Canvas 选区代码，提升可读性与健壮性：',
        add_types: '请为以下 Canvas 选区代码补充完整严格的类型注解：',
        explain: '请逐行解释以下 Canvas 选区代码的逻辑与边界条件：',
        custom: String(req?.instruction || '请优化以下 Canvas 选区代码：'),
      };
      const prompt = [
        actionMap[String(req?.action ?? 'custom')] ?? actionMap.custom,
        doc ? `[Canvas: ${doc.title} v${doc.version} (${doc.language})]` : '',
        '```' + (doc?.language ?? ''),
        String(req?.selectedText ?? ''),
        '```',
      ]
        .filter(Boolean)
        .join('\n');
      const res = service.start({ sessionId: sid, text: prompt });
      return res.accepted
        ? { ok: true, runId: res.runId }
        : { ok: false, error: res.error?.message || 'Canvas action rejected' };
    });

    // ── 语音伴随（STT / TTS）──
    node.handle('voice:start', () => this.voiceService.start());
    node.handle('voice:stop', () => this.voiceService.stop());
    node.handle('voice:transcribe', async (req: any) =>
      this.voiceService.transcribe({
        audioBase64: String(req?.audioBase64 ?? ''),
        mimeType: req?.mimeType,
        language: req?.language,
      }),
    );
    node.handle('voice:synthesize', async (req: any) =>
      this.voiceService.synthesize({
        text: String(req?.text ?? ''),
        voice: req?.voice,
      }),
    );

    // ── 技能与工作流 ──
    const resolveWorkspace = (sessionId?: string): string => {
      if (sessionId) {
        const s = service.list().find((x) => x.id === sessionId);
        if (s?.workspace) return s.workspace;
      }
      return service.list()[0]?.workspace ?? process.cwd();
    };
    node.handle('skills:list', (req: any) => listSkills(resolveWorkspace(req?.sessionId)));
    node.handle('workflow:list', (req: any) =>
      loadWorkspaceWorkflows(resolveWorkspace(req?.sessionId)).map((w) => ({
        id: w.id,
        name: w.name,
        stageCount: w.stages.length,
        ...(w.description ? { description: w.description } : {}),
      })),
    );
    node.handle('workflow:run', (req: any) => {
      const sid = String(req?.sessionId ?? service.list()[0]?.id ?? '');
      const wfId = String(req?.workflowId ?? '');
      if (!sid || !wfId) return { ok: false, error: 'sessionId and workflowId are required' };
      const res = service.start({
        sessionId: sid,
        text: `请调用 run_workflow 工具执行工作流 "${wfId}" 并汇报各阶段结果。`,
      });
      return res.accepted
        ? { ok: true, runId: res.runId }
        : { ok: false, error: res.error?.message || 'Workflow start rejected' };
    });

    // ── 逐 Hunk 真实 Diff 应用 ──
    node.handle('diff:applyPartial', (req: unknown) => {
      if (!this.deps.diff) return { ok: false, applied: 0, error: 'DiffReviewService unavailable' };
      return this.deps.diff.applyPartial(req as PartialApplyRequest);
    });

    // ── MCP 插件全量管理 ──
    const mcp = this.deps.mcp;
    node.handle('mcp:list', () => mcp?.list() ?? []);
    node.handle('mcp:add', async (req: unknown) => {
      if (!mcp) return { ok: false, error: 'MCP manager unavailable' };
      return mcp.add(req as McpAddRequest);
    });
    node.handle('mcp:remove', async (req: any) => {
      if (!mcp) return { ok: false, error: 'MCP manager unavailable' };
      return mcp.remove(String(req?.id ?? ''));
    });
    node.handle('mcp:restart', async (req: any) => {
      if (!mcp) return { ok: false, error: 'MCP manager unavailable' };
      return mcp.restart(String(req?.id ?? ''));
    });
    node.handle('mcp:getConfig', () => ({ ok: true, servers: mcp?.config() ?? [] }));
    node.handle('mcp:setConfig', async (req: any) => {
      if (!mcp) return { ok: false, error: 'MCP manager unavailable' };
      if (!Array.isArray(req?.servers)) return { ok: false, error: 'servers must be an array' };
      return mcp.replaceAll(req.servers);
    });

    // ── Dashboard 统计与审计查询 ──
    node.handle('dashboard:stats', () => service.dashboard());
    node.handle('audit:query', (req: unknown) => service.audit((req ?? {}) as AuditQueryRequest));

    // ── 排队队列与 Pull Requests ──
    node.handle('queue:list', (req: any) => service.getQueue(String(req?.sessionId ?? '')));
    node.handle('queue:update', (req: any) =>
      service.updateQueueItem(String(req?.sessionId ?? ''), String(req?.queueId ?? ''), String(req?.text ?? '')),
    );
    node.handle('queue:remove', (req: any) =>
      service.removeQueueItem(String(req?.sessionId ?? ''), String(req?.queueId ?? '')),
    );
    node.handle('queue:reorder', (req: any) =>
      service.reorderQueue(
        String(req?.sessionId ?? ''),
        Array.isArray(req?.queueIds) ? (req.queueIds as string[]) : [],
      ),
    );
    node.handle('pr:list', async (req: any) => {
      const ws = req?.workspacePath || resolveWorkspace(req?.sessionId);
      try {
        const { stdout } = await execFileAsync(
          'gh',
          [
            'pr',
            'list',
            '--limit',
            '20',
            '--json',
            'number,title,headRefName,state,isDraft,additions,deletions,changedFiles,author,updatedAt,url',
          ],
          { cwd: ws, timeout: 10_000, encoding: 'utf8' },
        );
        const rows = JSON.parse(stdout || '[]') as Array<Record<string, any>>;
        return {
          ok: true,
          workspacePath: ws,
          prs: rows.map((r) => ({
            id: Number(r.number ?? 0),
            title: String(r.title ?? ''),
            branch: String(r.headRefName ?? ''),
            status: r.isDraft
              ? 'draft'
              : String(r.state ?? 'OPEN').toLowerCase(),
            additions: Number(r.additions ?? 0),
            deletions: Number(r.deletions ?? 0),
            changedFiles: Number(r.changedFiles ?? 0),
            author: String(r.author?.login ?? 'unknown'),
            updatedAt: String(r.updatedAt ?? ''),
            url: r.url ? String(r.url) : undefined,
          })),
        };
      } catch (err) {
        return {
          ok: false,
          prs: [],
          error: err instanceof Error ? err.message : String(err),
        };
      }
    });

    // ── 定时任务（修复移动端 taskId 与桌面 id 参数统一 + enable/disable 幂等语义）──
    const resolveTaskId = (req: any): string => String(req?.id ?? req?.taskId ?? '');
    const setTaskEnabledIdempotent = (id: string, desired: boolean) => {
      if (!tasks || !id) return { ok: false, error: 'task id required' };
      const cur = tasks.list().find((t) => t.id === id);
      if (!cur) return { ok: false, error: `task not found: ${id}` };
      if (cur.enabled === desired) return { ok: true, task: cur };
      return tasks.toggle(id);
    };
    node.handle('task:list', () => tasks?.list() ?? []);
    node.handle('schedule:list', () => tasks?.list() ?? []);
    const createScheduleTask = (req: unknown) => {
      if (!tasks) return { ok: false, error: '定时任务宿主不可用' };
      const body = (req ?? {}) as Partial<ScheduleCreateRequest>;
      return tasks.create({
        name: String(body.name ?? '未命名任务'),
        cron: String(body.cron ?? '0 9 * * *'),
        prompt: String(body.prompt ?? ''),
        workspace: body.workspace || resolveWorkspace(),
        ...(body.model ? { model: body.model } : {}),
        ...(body.artifact ? { artifact: body.artifact } : {}),
        ...(body.policyMode ? { policyMode: body.policyMode } : {}),
        ...(typeof body.notify === 'boolean' ? { notify: body.notify } : {}),
      });
    };
    node.handle('task:create', createScheduleTask);
    node.handle('schedule:create', createScheduleTask);
    node.handle('task:delete', (req: any) =>
      tasks ? tasks.remove(resolveTaskId(req)) : { ok: false, error: '定时任务宿主不可用' },
    );
    node.handle('schedule:delete', (req: any) =>
      tasks ? tasks.remove(resolveTaskId(req)) : { ok: false, error: '定时任务宿主不可用' },
    );
    node.handle('task:run', (req: any) => tasks?.runNow(resolveTaskId(req)));
    node.handle('schedule:runNow', (req: any) => tasks?.runNow(resolveTaskId(req)));
    node.handle('task:enable', (req: any) => setTaskEnabledIdempotent(resolveTaskId(req), true));
    node.handle('task:disable', (req: any) => setTaskEnabledIdempotent(resolveTaskId(req), false));
    node.handle('schedule:toggle', (req: any) => tasks?.toggle(resolveTaskId(req)));

    // 设备管理与权限控制
    node.handle('device:list', () => this.registry.list());
    node.handle('device:revoke', (req: any) => ({ ok: this.registry.revoke(req.deviceId) }));
    node.handle('device:rename', (req: any) => ({
      ok: this.registry.rename(req.deviceId, req.name),
    }));
    node.handle('device:setPermissions', (req: any) => {
      const updated = this.registry.setPermissions(
        String(req?.deviceId ?? ''),
        (req?.permissions ?? {}) as Partial<DevicePermissions>,
      );
      if (updated) this.notifyState();
      return updated ? { ok: true, device: updated } : { ok: false, error: 'Device not found' };
    });
  }
}
