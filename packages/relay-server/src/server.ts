/**
 * 自托管 E2E 中继 WebSocket 服务器（M4.75 / M14 §14.9）。
 * 
 * 职责：
 *   1. 跨网络/异地访问路由：使处于家庭/内网 NAT 后的 Desktop Agent 与外部蜂窝网络下的 Mobile App 无缝互联。
 *   2. 双向管道中继（零内容透传）：
 *      - 桌面端发起出站长连接（/tunnel?nodeId=...），穿透所有路由器防火墙与 NAT；
 *      - 移动端连接（/node/<nodeId>），中继建立虚拟信道并双向转发数据包；
 *      - 中继不解密、不存储业务数据与凭据。
 *   3. 提供 /healthz 健康探针。
 */
import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { WebSocket, WebSocketServer } from 'ws';
import { RelayRouter } from './relay.js';

export interface RelayServerOptions {
  port?: number;
  host?: string;
  secret?: string;
  logging?: boolean;
}

export interface TunnelNode {
  nodeId: string;
  ws: WebSocket;
  connectedAt: number;
  channels: Map<string, WebSocket>;
}

export class RelayServer {
  private server: http.Server | null = null;
  private wss: WebSocketServer | null = null;
  private readonly router: RelayRouter;
  private readonly nodes = new Map<string, TunnelNode>();
  private readonly startedAt = Date.now();
  private readonly port: number;
  private readonly host: string;
  private readonly secret?: string;

  constructor(opts: RelayServerOptions = {}) {
    this.port = opts.port ?? 8788;
    this.host = opts.host ?? '0.0.0.0';
    this.secret = opts.secret ?? process.env.MOZI_RELAY_SECRET;
    this.router = new RelayRouter({ logging: opts.logging ?? false });
  }

  async start(): Promise<{ port: number; host: string }> {
    return new Promise((resolve, reject) => {
      this.server = http.createServer((req, res) => {
        const url = new URL(req.url ?? '/', `http://${req.headers.host || 'localhost'}`);
        if (url.pathname === '/healthz' || url.pathname === '/health') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              ok: true,
              onlineNodes: this.nodes.size,
              nodeIds: [...this.nodes.keys()],
              uptimeMs: Date.now() - this.startedAt,
            }),
          );
          return;
        }

        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Mozi Relay Server');
      });

      this.wss = new WebSocketServer({ noServer: true });

      this.server.on('upgrade', (req, socket, head) => {
        const url = new URL(req.url ?? '/', `http://${req.headers.host || 'localhost'}`);
        const pathname = url.pathname;

        // 桌面端隧道连接：/tunnel?nodeId=xxx&secret=xxx
        if (pathname === '/tunnel') {
          const nodeId = url.searchParams.get('nodeId');
          const token = url.searchParams.get('secret');

          if (!nodeId) {
            socket.write('HTTP/1.1 400 Bad Request\r\n\r\nMissing nodeId');
            socket.destroy();
            return;
          }

          if (this.secret && token !== this.secret) {
            socket.write('HTTP/1.1 401 Unauthorized\r\n\r\nInvalid relay secret');
            socket.destroy();
            return;
          }

          this.wss?.handleUpgrade(req, socket, head, (ws) => {
            this.handleTunnelNode(nodeId, ws);
          });
          return;
        }

        // 移动端客户端连接：/node/:nodeId
        if (pathname.startsWith('/node/')) {
          const nodeId = decodeURIComponent(pathname.slice('/node/'.length).trim());
          if (!nodeId) {
            socket.write('HTTP/1.1 400 Bad Request\r\n\r\nMissing nodeId in path');
            socket.destroy();
            return;
          }

          const targetNode = this.nodes.get(nodeId);
          if (!targetNode || targetNode.ws.readyState !== WebSocket.OPEN) {
            socket.write('HTTP/1.1 404 Not Found\r\n\r\nTarget node is offline');
            socket.destroy();
            return;
          }

          this.wss?.handleUpgrade(req, socket, head, (ws) => {
            this.handleMobileClient(targetNode, ws);
          });
          return;
        }

        socket.write('HTTP/1.1 404 Not Found\r\n\r\nUnknown endpoint');
        socket.destroy();
      });

      this.server.on('error', reject);
      this.server.listen(this.port, this.host, () => {
        resolve({ port: this.port, host: this.host });
      });
    });
  }

  private handleTunnelNode(nodeId: string, ws: WebSocket): void {
    // 若同一节点已有旧连接，先优雅清理
    const existing = this.nodes.get(nodeId);
    if (existing) {
      existing.channels.forEach((chWs) => {
        try {
          chWs.close(1001, 'Node reconnected');
        } catch {}
      });
      existing.ws.close(1001, 'Superseded by new tunnel');
    }

    const node: TunnelNode = {
      nodeId,
      ws,
      connectedAt: Date.now(),
      channels: new Map(),
    };
    this.nodes.set(nodeId, node);

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as {
          t: string;
          channelId?: string;
          data?: unknown;
        };

        if (msg.t === 'data' && msg.channelId) {
          const clientWs = node.channels.get(msg.channelId);
          if (clientWs && clientWs.readyState === WebSocket.OPEN) {
            const payload = typeof msg.data === 'string' ? msg.data : JSON.stringify(msg.data);
            clientWs.send(payload);
          }
        } else if (msg.t === 'close' && msg.channelId) {
          const clientWs = node.channels.get(msg.channelId);
          if (clientWs) {
            node.channels.delete(msg.channelId);
            try {
              clientWs.close();
            } catch {}
          }
        }
      } catch {}
    });

    ws.on('close', () => {
      if (this.nodes.get(nodeId) === node) {
        this.nodes.delete(nodeId);
      }
      // 目标桌面端断开时，关闭所有接入的移动端虚拟连接
      node.channels.forEach((clientWs) => {
        try {
          clientWs.close(1001, 'Desktop node disconnected');
        } catch {}
      });
      node.channels.clear();
    });

    ws.on('error', () => {
      try {
        ws.close();
      } catch {}
    });

    // 发送隧道就绪通知
    ws.send(JSON.stringify({ t: 'tunnel-ready', nodeId }));
  }

  private handleMobileClient(node: TunnelNode, clientWs: WebSocket): void {
    const channelId = `ch_${randomBytes(8).toString('hex')}`;
    node.channels.set(channelId, clientWs);

    // 通知桌面端有新的移动客户端连入
    if (node.ws.readyState === WebSocket.OPEN) {
      node.ws.send(JSON.stringify({ t: 'open', channelId }));
    }

    clientWs.on('message', (raw) => {
      if (node.ws.readyState === WebSocket.OPEN) {
        node.ws.send(
          JSON.stringify({
            t: 'data',
            channelId,
            data: String(raw),
          }),
        );
      }
    });

    clientWs.on('close', () => {
      node.channels.delete(channelId);
      if (node.ws.readyState === WebSocket.OPEN) {
        node.ws.send(JSON.stringify({ t: 'close', channelId }));
      }
    });

    clientWs.on('error', () => {
      try {
        clientWs.close();
      } catch {}
    });
  }

  async stop(): Promise<void> {
    return new Promise((resolve) => {
      for (const node of this.nodes.values()) {
        node.channels.forEach((chWs) => {
          try {
            chWs.close();
          } catch {}
        });
        node.channels.clear();
        try {
          node.ws.close();
        } catch {}
      }
      this.nodes.clear();

      if (this.wss) {
        try {
          this.wss.close();
        } catch {}
      }
      if (this.server) {
        this.server.close(() => resolve());
      } else {
        resolve();
      }
    });
  }

  isNodeOnline(nodeId: string): boolean {
    const n = this.nodes.get(nodeId);
    return !!n && n.ws.readyState === WebSocket.OPEN;
  }

  getOnlineNodes(): string[] {
    return [...this.nodes.keys()];
  }
}
