import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { RemoteGatewayServer, rankLocalIpAddresses } from '../main/remote-gateway.js';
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

  it('桌面与移动端高价值功能同步：Canvas 同源同步、策略/模型切换、技能/工作流、会话增删与 taskId 幂等启停', async () => {
    const taskState = new Map<string, { id: string; name: string; enabled: boolean; runs: number }>([
      ['t-1', { id: 't-1', name: 'Nightly Check', enabled: false, runs: 0 }],
    ]);
    const mockTasks = {
      list: () =>
        [...taskState.values()].map((t) => ({
          id: t.id,
          name: t.name,
          enabled: t.enabled,
        })),
      create: (req: any) => {
        const id = `t-${taskState.size + 1}`;
        taskState.set(id, { id, name: req.name, enabled: true, runs: 0 });
        return { ok: true, task: { id, name: req.name, enabled: true } };
      },
      remove: (id: string) => ({ ok: taskState.delete(id) }),
      runNow: (id: string) => {
        const t = taskState.get(id);
        if (!t) return { ok: false, error: 'not found' };
        t.runs++;
        return { ok: true };
      },
      toggle: (id: string) => {
        const t = taskState.get(id);
        if (!t) return { ok: false, error: 'not found' };
        t.enabled = !t.enabled;
        return { ok: true, task: { id: t.id, enabled: t.enabled } };
      },
    } as any;

    const mcpServers = new Map<string, any>();
    const mockMcp = {
      list: () => [...mcpServers.values()],
      add: async (req: any) => {
        mcpServers.set(req.id, { id: req.id, status: 'connected', toolCount: 2 });
        return { ok: true, id: req.id };
      },
      remove: async (id: string) => ({ ok: mcpServers.delete(id) }),
      restart: async (id: string) => ({ ok: mcpServers.has(id) }),
      config: () => [...mcpServers.values()],
      replaceAll: async () => ({ ok: true }),
    } as any;

    const syncPort = 8801;
    const syncGateway = new RemoteGatewayServer({
      service,
      settings,
      mcp: mockMcp,
      tasks: mockTasks,
      userDataDir: tmpDir,
      port: syncPort,
    });
    await syncGateway.start();

    try {
      const code = syncGateway.getStatus().pairingCode;
      const transport = new WssTransport(`ws://localhost:${syncPort}`);
      const client = new MobileRemoteClient(transport, {
        deviceName: 'Pixel 9 Pro (Parity Test)',
        platform: 'android',
        pubKey: 'mock-pub-key-parity',
      });
      await client.connect({ pairingCode: code });
      const dev = client.currentDevice()!;
      await client.auth(dev.deviceId, dev.token);

      // 1. 修复验证：task:enable / task:disable / task:run 兼容 { taskId } 且幂等
      await client.invoke('task:enable', { taskId: 't-1' });
      expect(taskState.get('t-1')?.enabled).toBe(true);
      await client.invoke('task:enable', { taskId: 't-1' }); // 重复 enable 不得反向关闭
      expect(taskState.get('t-1')?.enabled).toBe(true);
      await client.invoke('task:run', { taskId: 't-1' });
      expect(taskState.get('t-1')?.runs).toBe(1);
      await client.invoke('task:disable', { taskId: 't-1' });
      expect(taskState.get('t-1')?.enabled).toBe(false);

      // 2. Canvas 双向同步 + canvas:updated 推送
      const pushes: any[] = [];
      client.onPush((f) => pushes.push(f));
      const updated = (await client.invoke('canvas:update', {
        sessionId: 'sync-s1',
        content: 'export const synced = true;',
        patchDescription: 'Mobile Edit',
      })) as any;
      expect(updated.version).toBe(1);
      const fetched = (await client.invoke('canvas:get', { sessionId: 'sync-s1' })) as any;
      expect(fetched.content).toBe('export const synced = true;');
      await new Promise((r) => setTimeout(r, 80));
      expect(pushes.some((p) => p.channel === 'canvas:updated')).toBe(true);

      // 3. RBAC 权限校验：默认设备不可改审批策略（ERR_FORBIDDEN），但可切模型；授权 changePolicy 后可改策略
      await expect(
        client.invoke('config:set', { patch: { policyMode: 'full-auto' } }),
      ).rejects.toThrow(/ERR_FORBIDDEN/);

      const modelRes = (await client.invoke('config:setModel', {
        defaultModel: 'deepseek-chat',
      })) as any;
      expect(modelRes.ok).toBe(true);
      expect(modelRes.defaultModel).toBe('deepseek-chat');

      const record = (syncGateway as any).registry.get(dev.deviceId);
      record.permissions.changePolicy = true;
      const cfgRes = (await client.invoke('config:set', {
        patch: { policyMode: 'full-auto' },
      })) as any;
      expect(cfgRes.ok).toBe(true);
      expect(cfgRes.policyMode).toBe('full-auto');

      const skills = (await client.invoke('skills:list', {})) as any[];
      expect(Array.isArray(skills)).toBe(true);
      expect(skills.length).toBeGreaterThan(0);

      const workflows = (await client.invoke('workflow:list', {})) as any[];
      expect(Array.isArray(workflows)).toBe(true);

      const voice = (await client.invoke('voice:start', {})) as any;
      expect(voice.ok).toBe(true);
      expect(typeof voice.configured).toBe('boolean');

      // 4. 会话新建、分叉、切工作区与删除
      const created = (await client.invoke('session:create', { workspaceRoot: tmpDir })) as any;
      expect(created.ok).toBe(true);
      expect(created.sessionId).toBeTruthy();
      const wsRes = (await client.invoke('session:setWorkspace', {
        sessionId: created.sessionId,
        workspaceRoot: tmpDir,
      })) as any;
      expect(wsRes.ok).toBe(true);
      const forked = (await client.invoke('session:fork', { sessionId: created.sessionId })) as any;
      expect(forked.ok).toBe(true);
      expect(forked.sessionId).not.toBe(created.sessionId);
      const del = (await client.invoke('session:delete', { sessionId: created.sessionId })) as any;
      expect(del.ok).toBe(true);

      // 5. 全量镜像：定时任务创建/删除 + MCP 增删重启 + Dashboard 统计与审计日志 + 设备权限配置
      const taskCreate = (await client.invoke('schedule:create', {
        name: 'CI Check',
        cron: '0 8 * * *',
        prompt: 'run checks',
        workspace: tmpDir,
      })) as any;
      expect(taskCreate.ok).toBe(true);
      const taskDel = (await client.invoke('schedule:delete', {
        taskId: taskCreate.task.id,
      })) as any;
      expect(taskDel.ok).toBe(true);

      const mcpAdd = (await client.invoke('mcp:add', {
        id: 'github',
        transport: 'stdio',
        command: 'npx',
        args: ['-y', '@mcp/github'],
      })) as any;
      expect(mcpAdd.ok).toBe(true);
      const mcpList = (await client.invoke('mcp:list', {})) as any[];
      expect(mcpList.some((m) => m.id === 'github')).toBe(true);
      const mcpRestart = (await client.invoke('mcp:restart', { id: 'github' })) as any;
      expect(mcpRestart.ok).toBe(true);
      const mcpRemove = (await client.invoke('mcp:remove', { id: 'github' })) as any;
      expect(mcpRemove.ok).toBe(true);

      const stats = (await client.invoke('dashboard:stats', {})) as any;
      expect(stats).toHaveProperty('approvals');
      const audit = (await client.invoke('audit:query', {})) as any[];
      expect(Array.isArray(audit)).toBe(true);

      // 授予 manageDevices 后可调整设备权限
      record.permissions.manageDevices = true;
      const permRes = (await client.invoke('device:setPermissions', {
        deviceId: dev.deviceId,
        permissions: { viewWorkspaceFiles: true },
      })) as any;
      expect(permRes.ok).toBe(true);
      expect(permRes.device.permissions.viewWorkspaceFiles).toBe(true);

      client.close();
    } finally {
      await syncGateway.stop();
    }
  });

  it('rankLocalIpAddresses 过滤 Mihomo 虚构 IP 并优先返回物理局域网网卡地址', () => {
    const ranked = rankLocalIpAddresses({
      Mihomo: [{ address: '198.18.0.1', netmask: '255.254.0.0', family: 'IPv4', mac: '00:00:00:00:00:00', internal: false, cidr: '198.18.0.1/15' }],
      Tailscale: [{ address: '100.106.119.113', netmask: '255.192.0.0', family: 'IPv4', mac: '00:00:00:00:00:00', internal: false, cidr: '100.106.119.113/10' }],
      'VMware Network Adapter VMnet8': [{ address: '192.168.131.1', netmask: '255.255.255.0', family: 'IPv4', mac: '00:00:00:00:00:00', internal: false, cidr: '192.168.131.1/24' }],
      'vEthernet (WSL (Hyper-V firewall))': [{ address: '172.31.224.1', netmask: '255.255.240.0', family: 'IPv4', mac: '00:00:00:00:00:00', internal: false, cidr: '172.31.224.1/20' }],
      以太网: [{ address: '192.168.20.183', netmask: '255.255.255.0', family: 'IPv4', mac: '00:00:00:00:00:00', internal: false, cidr: '192.168.20.183/24' }],
      Loopback: [{ address: '127.0.0.1', netmask: '255.0.0.0', family: 'IPv4', mac: '00:00:00:00:00:00', internal: true, cidr: '127.0.0.1/8' }],
    });
    expect(ranked).not.toContain('198.18.0.1');
    expect(ranked).not.toContain('127.0.0.1');
    expect(ranked[0]).toBe('192.168.20.183');
    expect(ranked[1]).toBe('100.106.119.113');
  });

  it('RemoteGatewayServer 端口冲突时不抛出未捕获异常并自动顺延下一可用端口', async () => {
    const tmp2 = fs.mkdtempSync(path.join(os.tmpdir(), 'mozi-gw-conflict-'));
    const settings2 = new SettingsStore({
      configPath: path.join(tmp2, 'settings.json'),
      secretsPath: path.join(tmp2, 'secrets.json'),
    });
    const service2 = new AgentService({
      sessionDir: path.join(tmp2, 'sessions'),
      emit: () => {},
      providers: () => ({ list: () => [], get: () => undefined } as any),
    });
    // beforeEach 已占用 TEST_PORT，第二个网关请求同一端口应自动顺延至 TEST_PORT + 1
    const gw2 = new RemoteGatewayServer({
      service: service2,
      settings: settings2,
      userDataDir: tmp2,
      port: TEST_PORT,
    });
    try {
      await gw2.start();
      const st = gw2.getStatus();
      expect(st.enabled).toBe(true);
      expect(st.port).toBe(TEST_PORT + 1);
    } finally {
      await gw2.stop();
      fs.rmSync(tmp2, { recursive: true, force: true });
    }
  });
});
