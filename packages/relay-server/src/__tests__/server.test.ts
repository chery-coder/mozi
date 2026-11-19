import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { RelayServer } from '../server.js';

describe('RelayServer WebSocket 隧道中继', () => {
  let server: RelayServer;
  const testPort = 18788;

  beforeEach(async () => {
    server = new RelayServer({ port: testPort });
    await server.start();
  });

  afterEach(async () => {
    await server.stop();
  });

  it('桌面端注册隧道后，移动端能通过中继与桌面端双向通信', async () => {
    const nodeId = 'test-desktop-node';
    const desktopMessages: string[] = [];

    // 1. 桌面端作为出站节点连入中继
    const desktopWs = new WebSocket(`ws://127.0.0.1:${testPort}/tunnel?nodeId=${nodeId}`);
    desktopWs.on('message', (d) => desktopMessages.push(String(d)));

    await new Promise<void>((resolve, reject) => {
      desktopWs.on('open', () => resolve());
      desktopWs.on('error', reject);
    });

    // 等待 tunnel-ready
    while (!desktopMessages.length) {
      await new Promise((r) => setTimeout(r, 20));
    }
    const firstMsg = JSON.parse(desktopMessages.shift()!);
    expect(firstMsg).toMatchObject({ t: 'tunnel-ready', nodeId });
    expect(server.isNodeOnline(nodeId)).toBe(true);

    // 2. 移动端作为客户端连入 /node/test-desktop-node
    const mobileMessages: string[] = [];
    const mobileWs = new WebSocket(`ws://127.0.0.1:${testPort}/node/${nodeId}`);
    mobileWs.on('message', (d) => mobileMessages.push(String(d)));

    await new Promise<void>((resolve, reject) => {
      mobileWs.on('open', () => resolve());
      mobileWs.on('error', reject);
    });

    // 桌面端收到 open 事件
    while (!desktopMessages.length) {
      await new Promise((r) => setTimeout(r, 20));
    }
    const openMsg = JSON.parse(desktopMessages.shift()!);
    expect(openMsg.t).toBe('open');
    const channelId = openMsg.channelId;
    expect(channelId).toBeTruthy();

    // 3. 移动端发送请求帧（模拟 pair 或 invoke）
    mobileWs.send(JSON.stringify({ t: 'ping' }));

    while (!desktopMessages.length) {
      await new Promise((r) => setTimeout(r, 20));
    }
    const dataMsg = JSON.parse(desktopMessages.shift()!);
    expect(dataMsg.t).toBe('data');
    expect(dataMsg.channelId).toBe(channelId);
    expect(JSON.parse(dataMsg.data)).toEqual({ t: 'ping' });

    // 4. 桌面端返回响应帧（模拟 pong）
    desktopWs.send(JSON.stringify({
      t: 'data',
      channelId,
      data: JSON.stringify({ t: 'pong' }),
    }));

    while (!mobileMessages.length) {
      await new Promise((r) => setTimeout(r, 20));
    }
    const mobileMsg = JSON.parse(mobileMessages.shift()!);
    expect(mobileMsg).toEqual({ t: 'pong' });

    desktopWs.close();
    mobileWs.close();
  });
});
