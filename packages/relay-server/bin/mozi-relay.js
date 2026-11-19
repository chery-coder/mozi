#!/usr/bin/env node
import { RelayServer } from '../dist/server.js';

const port = Number(process.env.MOZI_RELAY_PORT || process.argv[2] || 8788);
const secret = process.env.MOZI_RELAY_SECRET;

const server = new RelayServer({ port, secret, logging: true });
server.start().then(({ port }) => {
  console.log(`[Mozi Relay] 服务已启动: http://0.0.0.0:${port}`);
  console.log(`  - 节点接入端点: ws://0.0.0.0:${port}/tunnel?nodeId=<nodeId>`);
  console.log(`  - 移动客户端端点: ws://0.0.0.0:${port}/node/<nodeId>`);
  console.log(`  - 健康检查接口: http://0.0.0.0:${port}/healthz`);
}).catch((err) => {
  console.error('[Mozi Relay] 启动失败:', err);
  process.exit(1);
});
