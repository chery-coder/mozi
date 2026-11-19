import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { RemoteGatewayServer } from '../main/remote-gateway.js';
import { AgentService } from '../main/agent-service.js';
import { SettingsStore } from '../main/settings-store.js';
import { WssTransport, MobileRemoteClient } from '../../../../apps/mobile/src/transport.js';
import { RelayServer } from '../../../../packages/relay-server/dist/server.js';

describe('移动端与桌面端互联集成测试 (Mobile & Desktop Interconnect)', () => {
  let tmpDir: string;
  let service: AgentService;
  let settings: SettingsStore;
  let gateway: RemoteGatewayServer;
  let relay: RelayServer;
  const TEST_PORT = 8799;
  const RELAY_PORT = 18789;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mozi-interconnect-test-'));
    settings = new SettingsStore({
      configPath: path.join(tmpDir, 'settings.json'),
      secretsPath: path.join(tmpDir, 'secrets.json'),
    });

    service = new AgentService({
      sessionDir: path.join(tmpDir, 'sessions'),
      emit: () => {},
      providers: () => ({ list: () => [], get: () => undefined } as any),
    });

    gateway = new RemoteGatewayServer({
      service,
      settings,
      userDataDir: tmpDir,
      port: TEST_PORT,
    });

    await gateway.start();

    // 启动中继服务器
    relay = new RelayServer({ port: RELAY_PORT });
    await relay.start();
  });

  afterEach(async () => {
    await gateway.stop();
    await relay.stop();
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {}
  });

  it('局域网直连全链路：配对码生成 → 移动端 WSS 连接与配对 → Token 认证 → 会话列表查询 → 实时事件广播', async () => {
    // 1. 获取网关状态与 6 位动态配对码
    const status = gateway.getStatus();
    expect(status.enabled).toBe(true);
    expect(status.port).toBe(TEST_PORT);
    expect(status.pairingCode).toMatch(/^\d{6}$/);

    // 2. 初始化移动端客户端
    const transport = new WssTransport(`ws://localhost:${TEST_PORT}`);
    const client = new MobileRemoteClient(transport, {
      deviceName: 'iPhone 16 Pro (LAN Test)',
      platform: 'ios',
      pubKey: 'test-pubkey-base64',
    });

    // 3. 执行配对流程
    await client.connect({ pairingCode: status.pairingCode });
    const currentDev = client.currentDevice();
    expect(currentDev).not.toBeNull();
    expect(currentDev?.deviceId).toMatch(/^dev_/);
    expect(client.state()).toBe('connected');

    // 4. 执行 Token 认证流程
    await client.auth(currentDev!.deviceId, currentDev!.token);
    expect(client.currentPermissions()).toBeDefined();

    // 5. 移动端 invoke 查询桌面端会话列表
    const sessions = await client.invoke<any[]>('session:list', {});
    expect(Array.isArray(sessions)).toBe(true);

    // 6. 测试桌面端向移动端实时推送事件
    const receivedPushes: any[] = [];
    client.onPush((frame) => {
      receivedPushes.push(frame);
    });

    // 桌面端广播状态变更
    gateway.broadcastStatus({ sessionId: 'test-sess-1', state: 'running' });

    // 等待推送帧到达
    await new Promise((r) => setTimeout(r, 200));

    expect(receivedPushes.length).toBeGreaterThan(0);
    const statusPush = receivedPushes.find((p) => p.channel === 'session:status');
    expect(statusPush).toBeDefined();
    expect(statusPush.payload.state).toBe('running');

    client.close();
  });

  it('异地中继跨网络互联：桌面端连接 Relay 隧道 → 异地移动端连入 /node/:nodeId → 配对与任务交互', async () => {
    // 1. 桌面端配置并开启异地中继隧道模式
    gateway.setRelayConfig(`ws://127.0.0.1:${RELAY_PORT}`);
    const updatedStatus = gateway.setMode('relay');
    expect(updatedStatus.mode).toBe('relay');
    expect(updatedStatus.nodeId).toBeTruthy();

    // 等待桌面端与中继服务器握手成功
    await new Promise((r) => setTimeout(r, 150));
    expect(relay.isNodeOnline(gateway.nodeId)).toBe(true);

    // 2. 模拟外地手机连入中继地址（模拟在外地 4G/5G 网络）
    const relayNodeUrl = `ws://127.0.0.1:${RELAY_PORT}/node/${gateway.nodeId}`;
    const transport = new WssTransport(relayNodeUrl);
    const client = new MobileRemoteClient(transport, {
      deviceName: 'iPhone 16 (Cellular 5G Test)',
      platform: 'ios',
      pubKey: 'wan-pubkey-base64',
    });

    // 3. 执行异地配对流程
    const pairingCode = gateway.getStatus().pairingCode;
    await client.connect({ pairingCode });
    const currentDev = client.currentDevice();
    expect(currentDev).not.toBeNull();
    expect(client.state()).toBe('connected');

    // 4. Token 认证
    await client.auth(currentDev!.deviceId, currentDev!.token);
    expect(client.currentPermissions()?.viewSessions).toBe(true);

    // 5. 异地下发指令与查询会话
    const sessions = await client.invoke<any[]>('session:list', {});
    expect(Array.isArray(sessions)).toBe(true);

    // 6. 异地实时事件接收测试
    const receivedPushes: any[] = [];
    client.onPush((frame) => {
      receivedPushes.push(frame);
    });

    gateway.broadcastStatus({ sessionId: 'wan-sess-1', state: 'completed' });

    await new Promise((r) => setTimeout(r, 200));
    const statusPush = receivedPushes.find((p) => p.channel === 'session:status');
    expect(statusPush).toBeDefined();
    expect(statusPush.payload.state).toBe('completed');

    client.close();
  });
});
