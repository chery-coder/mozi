import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { RemoteGatewayServer } from '../main/remote-gateway.js';
import { AgentService } from '../main/agent-service.js';
import { SettingsStore } from '../main/settings-store.js';
import { WssTransport, MobileRemoteClient } from '../../../../apps/mobile/src/transport.js';

describe('移动端与桌面端互联集成测试 (Mobile & Desktop Interconnect)', () => {
  let tmpDir: string;
  let service: AgentService;
  let settings: SettingsStore;
  let gateway: RemoteGatewayServer;
  const TEST_PORT = 8799;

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
  });

  afterEach(async () => {
    await gateway.stop();
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {}
  });

  it('全链路测试：配对码生成 → 移动端 WSS 连接与配对 → Token 认证 → 会话列表查询 → 实时事件广播', async () => {
    // 1. 获取网关状态与 6 位动态配对码
    const status = gateway.getStatus();
    expect(status.enabled).toBe(true);
    expect(status.port).toBe(TEST_PORT);
    expect(status.pairingCode).toMatch(/^\d{6}$/);

    // 2. 初始化移动端客户端
    const transport = new WssTransport(`ws://localhost:${TEST_PORT}`);
    const client = new MobileRemoteClient(transport, {
      deviceName: 'iPhone 16 Pro (Test)',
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
    gateway.broadcastPush('session:status', { sessionId: 'test-sess-1', state: 'running' });

    // 等待推送帧到达
    await new Promise((r) => setTimeout(r, 200));

    expect(receivedPushes.length).toBeGreaterThan(0);
    const statusPush = receivedPushes.find((p) => p.channel === 'session:status');
    expect(statusPush).toBeDefined();
    expect(statusPush.payload.state).toBe('running');

    // 7. 关闭移动端连接
    client.close();
  });
});
