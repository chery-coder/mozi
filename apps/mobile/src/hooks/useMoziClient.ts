import type {
  AuditEntry,
  DashboardStats,
  DevicePermissions,
  McpAddRequest,
  McpServerInfo,
  PartialApplyRequest,
  ProviderSummary,
  QueuedPrompt,
  RemotePush,
  SessionState,
  SessionSummary,
  SkillSummary,
} from '@mozi/protocol';
import type { AgentEvent, ApprovalReason, CanvasDocument, PolicyMode, TokenUsage } from '@mozi/shared';
/**
 * useMoziClient：移动端远程客户端单例 store + React 绑定（M4.75 / M14 §14.8）。
 *
 * 设计要点：
 *  - 单例 store（非 Context）：App 与五个页面共享同一条 WSS 连接与缓存快照；
 *  - useSyncExternalStore：快照为不可变引用，仅 set 时重渲染；
 *  - 配对成功后 deviceId/token 持久化（web: localStorage；native 平台后续接 AsyncStorage），
 *    下次启动可免配对码直接走 auth 重连（§14.4）；
 *  - 推送事件落缓存：engine:event → 事件流/审批票据；session:status → 会话状态与 busy 位。
 */
import React from 'react';
import type { ClientConnState, DevicePageItem, TaskPageItem } from '../client';
import { MobileRemoteClient, WssTransport } from '../transport';

/** 审批票据（收件箱条目；risk 与 @mozi/protocol ApprovalRisk 对齐）。 */
export interface ApprovalTicket {
  callId: string;
  sessionId: string;
  callName: string;
  summary: string;
  risk: 'safe' | 'side-effect' | 'network' | 'high';
  /** 来自子智能体时非空（§12.7 冒泡）。 */
  agentType?: string;
  /** null = 待处理；allow/deny = 已决。 */
  decision: 'allow' | 'deny' | null;
  ts: number;
}

/** 会话事件流渲染项。 */
export interface SessionEventItem {
  seq: number;
  sessionId: string;
  event: AgentEvent;
}

export interface SavedNodeCredential {
  url: string;
  deviceId: string;
  token: string;
  deviceName: string;
  lastUsedAt: number;
}

export interface MobileWorkflowItem {
  id: string;
  name: string;
  stageCount: number;
  description?: string;
}

export interface MobilePrItem {
  id: number;
  title: string;
  branch: string;
  status: string;
  additions: number;
  deletions: number;
  changedFiles: number;
  author: string;
  updatedAt: string;
  url?: string;
}

export interface MoziClientSnapshot {
  connState: ClientConnState;
  connected: boolean;
  busy: boolean;
  deviceId: string | null;
  deviceName: string;
  activeNodeUrl: string | null;
  savedNodes: SavedNodeCredential[];
  error: string | null;
  permissions: DevicePermissions | null;
  sessions: SessionSummary[];
  activeSessionId: string | null;
  events: SessionEventItem[];
  approvals: ApprovalTicket[];
  tasks: TaskPageItem[];
  devices: DevicePageItem[];
  providers: ProviderSummary[];
  policyMode: PolicyMode;
  defaultModel: string;
  skills: SkillSummary[];
  workflows: MobileWorkflowItem[];
  prs: MobilePrItem[];
  queue: QueuedPrompt[];
  activeCanvas: CanvasDocument | null;
  voiceStatus: { configured: boolean; message?: string };
  mcpServers: McpServerInfo[];
  stats: DashboardStats | null;
  auditEntries: AuditEntry[];
}

const EVENTS_MAX = 300;
const DEFAULT_URL = 'ws://localhost:8787';

// ── 持久化（web: localStorage；native 运行时无 localStorage 则跳过）────

interface SavedCredential {
  url: string;
  deviceId: string;
  token: string;
  deviceName: string;
}

function loadSaved(): SavedCredential | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem('mozi.device');
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedCredential>;
    if (!parsed.url || !parsed.deviceId || !parsed.token) return null;
    return {
      url: parsed.url,
      deviceId: parsed.deviceId,
      token: parsed.token,
      deviceName: parsed.deviceName ?? 'Mozi 移动端',
    };
  } catch {
    return null;
  }
}

function saveSaved(cred: SavedCredential | null): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (cred) {
      localStorage.setItem('mozi.device', JSON.stringify(cred));
      upsertSavedNode({ ...cred, lastUsedAt: Date.now() });
    } else {
      localStorage.removeItem('mozi.device');
    }
  } catch {
    /* 存储不可用：忽略 */
  }
}

function loadSavedNodes(): SavedNodeCredential[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem('mozi.nodes');
    if (raw) {
      const arr = JSON.parse(raw) as SavedNodeCredential[];
      if (Array.isArray(arr)) return arr.filter((n) => n?.url && n?.deviceId && n?.token);
    }
    const single = loadSaved();
    return single ? [{ ...single, lastUsedAt: Date.now() }] : [];
  } catch {
    return [];
  }
}

function saveNodesList(nodes: SavedNodeCredential[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem('mozi.nodes', JSON.stringify(nodes));
  } catch {
    /* ignore */
  }
}

function upsertSavedNode(node: SavedNodeCredential): SavedNodeCredential[] {
  const list = loadSavedNodes().filter((n) => n.url !== node.url);
  const next = [node, ...list].slice(0, 12);
  saveNodesList(next);
  return next;
}

// ── 工具 ─────────────────────────────────────────────────────────────

/** 工具参数 → 单行摘要（收件箱展示用）。 */
function summarizeArgs(args: unknown): string {
  try {
    if (args === null || args === undefined) return '';
    const s = typeof args === 'string' ? args : JSON.stringify(args);
    const one = s.replace(/\s+/g, ' ').trim();
    return one.length > 110 ? `${one.slice(0, 110)}…` : one;
  } catch {
    return '';
  }
}

function fmtTime(iso?: string): string {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    return `${hh}:${mi}`;
  } catch {
    return '';
  }
}

export { fmtTime };

/** 审批风险等级（§14.5 / 与 M6 RiskAnalyzer 输出对齐）。 */
export type ApprovalRiskLevel = 'safe' | 'side-effect' | 'network' | 'high';

const RISK_ORDER: Record<ApprovalRiskLevel, number> = {
  safe: 0,
  'side-effect': 1,
  network: 2,
  high: 3,
};

/** 从审批理由提取风险：risk 类取命今分段最高级；policy/manual 类按 side-effect 处理。 */
function riskFromReason(reason: ApprovalReason): ApprovalRiskLevel {
  if (reason.kind === 'risk') {
    return reason.segments.reduce<ApprovalRiskLevel>(
      (acc, seg) => (RISK_ORDER[seg.risk] > RISK_ORDER[acc] ? seg.risk : acc),
      'safe',
    );
  }
  return 'side-effect';
}

// ── 单例 store ───────────────────────────────────────────────────────

function isWebPreviewMode(): boolean {
  try {
    return (
      typeof window !== 'undefined' &&
      typeof window.location?.search === 'string' &&
      window.location.search.includes('preview=1')
    );
  } catch {
    return false;
  }
}

function buildInitialSnapshot(): MoziClientSnapshot {
  if (isWebPreviewMode()) {
    return {
      connState: 'connected',
      connected: true,
      busy: false,
      deviceId: 'ios-15pro-01',
      deviceName: 'iPhone 15 Pro',
      error: null,
      permissions: {
        viewSessions: true,
        viewWorkspaceFiles: true,
        sendMessage: true,
        approveRequests: 'standard',
        triggerTasks: true,
        manageDevices: true,
        changePolicy: false,
      },
      sessions: [
        {
          id: 'session_mobile_1',
          project: 'mozi',
          model: 'gpt-5.6-sol',
          state: 'running',
          updatedAt: '2026-12-01T18:05:00.000Z',
          usage: { inputTokens: 3200, outputTokens: 920, totalTokens: 4120, model: 'gpt-5.6-sol' },
        },
        {
          id: 'session_mobile_2',
          project: 'mozi-mobile',
          model: 'gpt-4o',
          state: 'completed',
          updatedAt: '2026-12-01T15:20:00.000Z',
          usage: { inputTokens: 1800, outputTokens: 460, totalTokens: 2260, model: 'gpt-4o' },
        },
      ],
      activeSessionId: null,
      events: [
        {
          seq: 1,
          sessionId: 'session_mobile_1',
          event: {
            type: 'turn.started',
            turnId: 'turn_1',
            ts: '2026-12-01T18:04:00.000Z',
            input: '检查移动端五页的极简视觉与间距栅格是否全部达标。',
          },
        },
        {
          seq: 2,
          sessionId: 'session_mobile_1',
          event: {
            type: 'tool.completed',
            ts: '2026-12-01T18:04:04.000Z',
            callId: 'c1',
            result: {
              callId: 'c1',
              content: '已验证 Geist 字体、Reicon 18px/1.5px 图标与 4px 栅格。',
              isError: false,
              display: {
                kind: 'diff',
                file: 'apps/mobile/src/theme.ts',
                before: 'export const spacing = {\n  s8: 8,\n  s16: 16,\n};',
                after: 'export const spacing = {\n  s8: 8,\n  s16: 16,\n  s24: 24,\n};',
                hunks: 1,
              },
            },
          },
        },
        {
          seq: 3,
          sessionId: 'session_mobile_1',
          event: {
            type: 'message.completed',
            ts: '2026-12-01T18:04:08.000Z',
            message: {
              role: 'assistant',
              content: '五个移动端页面与底部导航已完成极简规范重构，留白与层级均对齐桌面端。',
            },
          },
        },
      ],
      approvals: [
        {
          callId: 'appr_1',
          sessionId: 'session_mobile_1',
          callName: 'edit_file',
          summary: 'apps/mobile/src/theme.ts',
          risk: 'side-effect',
          decision: null,
          ts: Date.now() - 30_000,
        },
        {
          callId: 'appr_2',
          sessionId: 'session_mobile_1',
          callName: 'shell',
          summary: 'rm -rf dist && pnpm build',
          risk: 'high',
          decision: null,
          ts: Date.now() - 10_000,
        },
      ],
      tasks: [
        {
          taskId: 'task_daily',
          name: '每日代码质量巡检',
          enabled: true,
          nextRunAt: '2026-12-02T09:00:00.000Z',
          lastStatus: 'success',
        },
        {
          taskId: 'task_dep',
          name: '依赖安全巡检',
          enabled: false,
          nextRunAt: '2026-12-03T10:00:00.000Z',
          lastStatus: 'never',
        },
      ],
      devices: [
        {
          deviceId: 'ios-15pro-01',
          name: 'iPhone 15 Pro',
          platform: 'ios',
          lastSeenAt: '2026-12-01T18:05:00.000Z',
        },
        {
          deviceId: 'ipad-pro-02',
          name: 'iPad Pro',
          platform: 'ios',
          lastSeenAt: '2026-12-01T12:30:00.000Z',
        },
      ],
      activeNodeUrl: 'ws://192.168.1.10:8787',
      savedNodes: [
        {
          url: 'ws://192.168.1.10:8787',
          deviceId: 'ios-15pro-01',
          token: 'preview',
          deviceName: '办公室台式机',
          lastUsedAt: Date.now(),
        },
        {
          url: 'wss://relay.mozi.dev/node/mozi_home',
          deviceId: 'ios-15pro-01',
          token: 'preview2',
          deviceName: '家里 Mac Studio',
          lastUsedAt: Date.now() - 3600_000,
        },
      ],
      providers: [
        {
          id: 'deepseek',
          model: 'deepseek-chat',
          models: ['deepseek-chat', 'deepseek-reasoner'],
          baseUrl: 'https://api.deepseek.com/v1',
          hasApiKey: true,
        },
        {
          id: 'openai',
          model: 'gpt-4o',
          models: ['gpt-4o', 'gpt-4o-mini'],
          baseUrl: 'https://api.openai.com/v1',
          hasApiKey: true,
        },
      ],
      policyMode: 'auto',
      defaultModel: 'deepseek::deepseek-chat',
      skills: [
        {
          id: 'builtin:code-review',
          name: '代码审阅',
          description: '自动审阅代码变更，识别风险与安全漏洞',
          category: 'builtin',
        },
        {
          id: 'project:release-guard',
          name: '发布门禁检查',
          description: '校验构建产物与 SHA-256 完整性',
          category: 'project',
        },
      ],
      workflows: [
        {
          id: 'ci-verify-flow',
          name: '架构-实现-测试自愈流水线',
          stageCount: 4,
          description: '拓扑分层执行设计与测试验证',
        },
      ],
      prs: [
        {
          id: 128,
          title: 'feat: 桌面与移动端全量镜像同步',
          branch: 'feat/mirror-parity',
          status: 'open',
          additions: 420,
          deletions: 86,
          changedFiles: 12,
          author: 'mozi',
          updatedAt: '2026-12-02T09:30:00.000Z',
        },
      ],
      queue: [
        { id: 'q1', text: '补齐端到端视觉验收并输出报告', createdAt: '2026-12-02T10:00:00.000Z' },
      ],
      activeCanvas: {
        id: 'canvas_preview',
        sessionId: 'session_mobile_1',
        title: 'theme.ts Canvas',
        language: 'typescript',
        content: 'export const spacing = {\n  s8: 8,\n  s16: 16,\n  s24: 24,\n};\n',
        version: 2,
        history: [
          {
            version: 1,
            timestamp: Date.now() - 60_000,
            content: 'export const spacing = { s8: 8, s16: 16 };\n',
            patchDescription: 'Initial',
          },
          {
            version: 2,
            timestamp: Date.now(),
            content: 'export const spacing = {\n  s8: 8,\n  s16: 16,\n  s24: 24,\n};\n',
            patchDescription: 'Add s24',
          },
        ],
      },
      voiceStatus: { configured: false },
      mcpServers: [
        {
          id: 'filesystem',
          transport: 'stdio',
          status: 'connected',
          toolCount: 8,
          latencyMs: 24,
        },
        {
          id: 'github',
          transport: 'http',
          status: 'connected',
          toolCount: 14,
          latencyMs: 112,
        },
      ],
      stats: {
        tokensByDay: [{ date: '2026-12-02', input: 12400, output: 3800 }],
        toolCalls: [
          { name: 'read_file', count: 18 },
          { name: 'edit_file', count: 9 },
        ],
        approvals: { allow: 14, deny: 2 },
        costByModel: [
          { model: 'deepseek-chat', costUsd: 0.0124 },
          { model: 'gpt-4o', costUsd: 0.0842 },
        ],
      },
      auditEntries: [
        {
          ts: '2026-12-02T10:15:00.000Z',
          sessionId: 'session_mobile_1',
          tool: 'edit_file',
          callId: 'c1',
          decision: 'allow',
          by: 'user',
        },
        {
          ts: '2026-12-02T10:12:00.000Z',
          sessionId: 'session_mobile_1',
          tool: 'shell',
          callId: 'c2',
          decision: 'deny',
          by: 'policy',
        },
      ],
    };
  }
  const saved = loadSaved();
  return {
    connState: 'disconnected',
    connected: false,
    busy: false,
    deviceId: null,
    deviceName: saved?.deviceName ?? 'Mozi 移动端',
    activeNodeUrl: saved?.url ?? null,
    savedNodes: loadSavedNodes(),
    error: null,
    permissions: null,
    sessions: [],
    activeSessionId: null,
    events: [],
    approvals: [],
    tasks: [],
    devices: [],
    providers: [],
    policyMode: 'auto',
    defaultModel: '',
    skills: [],
    workflows: [],
    prs: [],
    queue: [],
    activeCanvas: null,
    voiceStatus: { configured: false },
    mcpServers: [],
    stats: null,
    auditEntries: [],
  };
}

class MoziClientStore {
  private snapshot: MoziClientSnapshot = buildInitialSnapshot();
  private listeners = new Set<() => void>();
  private client: MobileRemoteClient | null = null;
  private transport: WssTransport | null = null;
  private url = DEFAULT_URL;

  // useSyncExternalStore 绑定（保持稳定引用）
  readonly subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  readonly getSnapshot = (): MoziClientSnapshot => this.snapshot;

  get state(): MoziClientSnapshot {
    return this.snapshot;
  }
  get deviceId(): string | null {
    return this.snapshot.deviceId;
  }

  private set(patch: Partial<MoziClientSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const fn of this.listeners) fn();
  }

  // ── 连接管理 ──────────────────────────────────────────────────────

  private buildClient(
    url: string,
    deviceName: string,
  ): { transport: WssTransport; client: MobileRemoteClient } {
    const transport = new WssTransport(url);
    const client = new MobileRemoteClient(transport, {
      deviceName,
      platform:
        typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent)
          ? 'android'
          : 'web',
      pubKey: 'pending-e2e-key', // E2E 密钥协商（crypto-box）后续里程碑接入
    });
    client.onPush((frame) => this.handlePush(frame));
    return { transport, client };
  }

  /** 配对 → 认证 → 拉取列表（首次连接）。 */
  async connect(opts: { url: string; pairingCode: string; deviceName: string }): Promise<void> {
    this.set({ error: null });
    const { transport, client } = this.buildClient(opts.url, opts.deviceName);
    await client.connect({ pairingCode: opts.pairingCode });
    const cred = client.currentDevice();
    if (!cred) throw new Error('配对未返回设备凭证');
    await client.auth(cred.deviceId, cred.token);
    this.client = client;
    this.transport = transport;
    this.url = opts.url;
    saveSaved({
      url: opts.url,
      deviceId: cred.deviceId,
      token: cred.token,
      deviceName: opts.deviceName,
    });
    this.set({
      connState: 'connected',
      connected: true,
      deviceId: cred.deviceId,
      deviceName: opts.deviceName,
      activeNodeUrl: opts.url,
      savedNodes: loadSavedNodes(),
      permissions: (client.currentPermissions() as DevicePermissions) ?? null,
    });
    await this.refresh();
  }

  /** 免配对码重连（已保存凭证走 auth 流程，§14.4）。 */
  async reconnect(): Promise<void> {
    const saved = loadSaved();
    if (!saved) throw new Error('无已保存的设备凭证');
    await this.connectWithSavedNode(saved);
  }

  /** 切换到另一台已配对桌面节点（多节点自由切场）。 */
  async switchNode(nodeUrl: string): Promise<void> {
    const target = loadSavedNodes().find((n) => n.url === nodeUrl);
    if (!target) throw new Error(`未找到已保存节点：${nodeUrl}`);
    this.transport?.close();
    this.client = null;
    this.transport = null;
    saveSaved(target);
    await this.connectWithSavedNode(target);
  }

  removeSavedNode(nodeUrl: string): void {
    const next = loadSavedNodes().filter((n) => n.url !== nodeUrl);
    saveNodesList(next);
    this.set({ savedNodes: next });
  }

  private async connectWithSavedNode(saved: SavedCredential): Promise<void> {
    this.set({ error: null });
    const { transport, client } = this.buildClient(saved.url, saved.deviceName);
    await transport.connect();
    await client.auth(saved.deviceId, saved.token);
    this.client = client;
    this.transport = transport;
    this.url = saved.url;
    this.set({
      connState: 'connected',
      connected: true,
      deviceId: saved.deviceId,
      deviceName: saved.deviceName,
      activeNodeUrl: saved.url,
      savedNodes: upsertSavedNode({ ...saved, lastUsedAt: Date.now() }),
      permissions: (client.currentPermissions() as DevicePermissions) ?? null,
    });
    await this.refresh();
  }

  hasSavedCredentials(): boolean {
    return loadSaved() !== null;
  }

  /** 断开并遗忘本设备凭证（设备页「退出」用）。 */
  logout(): void {
    this.transport?.close();
    this.client = null;
    this.transport = null;
    saveSaved(null);
    this.set({
      connState: 'disconnected',
      connected: false,
      busy: false,
      deviceId: null,
      permissions: null,
      sessions: [],
      activeSessionId: null,
      events: [],
      approvals: [],
      tasks: [],
      devices: [],
      error: null,
    });
  }

  /** 刷新会话 / 任务 / 设备以及工作台元数据（模型、策略、技能、工作流、PR）。 */
  async refresh(): Promise<void> {
    if (!this.client) return;
    const activeSid = this.snapshot.activeSessionId;
    const [sessions, rawTasks, devices, cfg, skills, workflows, prRes, mcpServers, stats] =
      await Promise.all([
        this.client.invoke<SessionSummary[]>('session:list', {}).catch(() => [] as SessionSummary[]),
        this.client.invoke<Array<Record<string, unknown>>>('task:list', {}).catch(() => []),
        this.client.invoke<DevicePageItem[]>('device:list', {}).catch(() => [] as DevicePageItem[]),
        this.client
          .invoke<{
            providers?: ProviderSummary[];
            policyMode?: PolicyMode;
            config?: Record<string, unknown>;
          }>('config:get', {})
          .catch(() => null),
        this.client
          .invoke<SkillSummary[]>('skills:list', activeSid ? { sessionId: activeSid } : {})
          .catch(() => [] as SkillSummary[]),
        this.client
          .invoke<MobileWorkflowItem[]>('workflow:list', activeSid ? { sessionId: activeSid } : {})
          .catch(() => [] as MobileWorkflowItem[]),
        this.client
          .invoke<{ ok?: boolean; prs?: MobilePrItem[] }>(
            'pr:list',
            activeSid ? { sessionId: activeSid } : {},
          )
          .catch(() => ({ ok: false, prs: [] as MobilePrItem[] })),
        this.client.invoke<McpServerInfo[]>('mcp:list', {}).catch(() => [] as McpServerInfo[]),
        this.client.invoke<DashboardStats | null>('dashboard:stats', {}).catch(() => null),
      ]);
    const tasks: TaskPageItem[] = rawTasks.map((t) => ({
      taskId: String(t.taskId ?? t.id ?? ''),
      name: String(t.name ?? '未命名任务'),
      enabled: Boolean(t.enabled),
      nextRunAt: typeof (t.nextRunAt ?? t.nextRun) === 'string' ? String(t.nextRunAt ?? t.nextRun) : undefined,
      lastStatus: typeof t.lastStatus === 'string' ? t.lastStatus : undefined,
    }));
    const defaultModel =
      typeof cfg?.config?.defaultModel === 'string'
        ? cfg.config.defaultModel
        : this.snapshot.defaultModel;
    this.set({
      sessions,
      tasks,
      devices,
      providers: cfg?.providers ?? this.snapshot.providers,
      policyMode: cfg?.policyMode ?? this.snapshot.policyMode,
      defaultModel,
      skills,
      workflows,
      prs: prRes?.prs ?? [],
      mcpServers,
      stats,
    });
  }

  async createSession(workspaceRoot?: string): Promise<string | null> {
    if (!this.client) return null;
    const res = await this.client.invoke<{ ok: boolean; sessionId?: string; summary?: SessionSummary }>(
      'session:create',
      workspaceRoot ? { workspaceRoot } : {},
    );
    await this.refresh();
    if (res?.sessionId) {
      await this.attachSession(res.sessionId);
      return res.sessionId;
    }
    return null;
  }

  async deleteSession(sessionId: string): Promise<void> {
    if (!this.client) return;
    await this.client.invoke('session:delete', { sessionId });
    if (this.snapshot.activeSessionId === sessionId) {
      this.set({ activeSessionId: null, events: [], activeCanvas: null });
    }
    await this.refresh();
  }

  async forkSession(sessionId: string): Promise<string | null> {
    if (!this.client) return null;
    const res = await this.client.invoke<{ ok: boolean; sessionId?: string }>('session:fork', {
      sessionId,
    });
    await this.refresh();
    return res?.sessionId ?? null;
  }

  async setPolicyMode(policyMode: PolicyMode): Promise<void> {
    if (!this.client) return;
    const res = await this.client.invoke<{ ok: boolean; policyMode?: PolicyMode }>('config:set', {
      patch: { policyMode },
    });
    this.set({ policyMode: res?.policyMode ?? policyMode });
  }

  async setDefaultModel(defaultModel: string): Promise<void> {
    if (!this.client) return;
    await this.client.invoke('config:setModel', { defaultModel });
    this.set({ defaultModel });
  }

  async loadCanvas(sessionId: string): Promise<CanvasDocument | null> {
    if (!this.client) return null;
    const doc = await this.client
      .invoke<CanvasDocument | null>('canvas:get', { sessionId })
      .catch(() => null);
    this.set({ activeCanvas: doc });
    return doc;
  }

  async updateCanvas(
    sessionId: string,
    content: string,
    patchDescription = 'Mobile Edit',
  ): Promise<CanvasDocument | null> {
    if (!this.client) return null;
    const doc = await this.client.invoke<CanvasDocument>('canvas:update', {
      sessionId,
      content,
      patchDescription,
    });
    this.set({ activeCanvas: doc });
    return doc;
  }

  async applyCanvasAction(
    sessionId: string,
    action: 'refactor' | 'add_types' | 'explain' | 'custom',
    selectedText: string,
    instruction?: string,
  ): Promise<{ ok: boolean; error?: string }> {
    if (!this.client) return { ok: false, error: '未连接节点' };
    return this.client.invoke('canvas:applyAction', {
      sessionId,
      action,
      selectedText,
      instruction,
    });
  }

  async transcribeVoice(
    audioBase64: string,
    mimeType = 'audio/webm',
  ): Promise<{ ok: boolean; text?: string; error?: string }> {
    if (!this.client) return { ok: false, error: '未连接节点' };
    const st = await this.client
      .invoke<{ ok: boolean; configured?: boolean; error?: string }>('voice:start', {})
      .catch(() => ({ ok: false, configured: false, error: '语音通道不可用' }));
    this.set({ voiceStatus: { configured: Boolean(st.configured), message: st.error } });
    const res = await this.client.invoke<{ ok: boolean; text?: string; error?: string }>(
      'voice:transcribe',
      { audioBase64, mimeType },
    );
    await this.client.invoke('voice:stop', {}).catch(() => {});
    return res;
  }

  async runWorkflow(workflowId: string): Promise<{ ok: boolean; error?: string }> {
    if (!this.client) return { ok: false, error: '未连接节点' };
    const sid = this.snapshot.activeSessionId ?? this.snapshot.sessions[0]?.id;
    return this.client.invoke('workflow:run', { sessionId: sid, workflowId });
  }

  async applyDiffPartial(req: PartialApplyRequest): Promise<{ ok: boolean; applied: number; error?: string }> {
    if (!this.client) return { ok: false, applied: 0, error: '未连接节点' };
    return this.client.invoke('diff:applyPartial', req);
  }

  async refreshQueue(sessionId: string): Promise<void> {
    if (!this.client) return;
    const queue = await this.client
      .invoke<QueuedPrompt[]>('queue:list', { sessionId })
      .catch(() => [] as QueuedPrompt[]);
    this.set({ queue });
  }

  async removeQueueItem(sessionId: string, queueId: string): Promise<void> {
    if (!this.client) return;
    const queue = await this.client
      .invoke<QueuedPrompt[]>('queue:remove', { sessionId, queueId })
      .catch(() => this.snapshot.queue);
    this.set({ queue });
  }

  async updateQueueItem(sessionId: string, queueId: string, text: string): Promise<void> {
    if (!this.client) return;
    const queue = await this.client
      .invoke<QueuedPrompt[]>('queue:update', { sessionId, queueId, text })
      .catch(() => this.snapshot.queue);
    this.set({ queue });
  }

  async reorderQueue(sessionId: string, queueIds: string[]): Promise<void> {
    if (!this.client) return;
    const queue = await this.client
      .invoke<QueuedPrompt[]>('queue:reorder', { sessionId, queueIds })
      .catch(() => this.snapshot.queue);
    this.set({ queue });
  }

  async setSessionWorkspace(
    sessionId: string,
    workspaceRoot: string,
  ): Promise<{ ok: boolean; error?: string }> {
    if (!this.client) return { ok: false, error: '未连接节点' };
    const res = await this.client.invoke<{ ok: boolean; error?: string }>('session:setWorkspace', {
      sessionId,
      workspaceRoot,
    });
    await this.refresh();
    return res;
  }

  async createTask(req: {
    name: string;
    cron: string;
    prompt: string;
    workspace?: string;
  }): Promise<{ ok: boolean; error?: string }> {
    if (!this.client) return { ok: false, error: '未连接节点' };
    const res = await this.client.invoke<{ ok: boolean; error?: string }>('schedule:create', req);
    await this.refresh();
    return res;
  }

  async deleteTask(taskId: string): Promise<void> {
    if (!this.client) return;
    await this.client.invoke('schedule:delete', { taskId });
    await this.refresh();
  }

  async addMcpServer(req: McpAddRequest): Promise<{ ok: boolean; error?: string }> {
    if (!this.client) return { ok: false, error: '未连接节点' };
    const res = await this.client.invoke<{ ok: boolean; error?: string }>('mcp:add', req);
    await this.refresh();
    return res;
  }

  async removeMcpServer(id: string): Promise<void> {
    if (!this.client) return;
    await this.client.invoke('mcp:remove', { id });
    await this.refresh();
  }

  async restartMcpServer(id: string): Promise<void> {
    if (!this.client) return;
    await this.client.invoke('mcp:restart', { id });
    await this.refresh();
  }

  async refreshDashboardAndAudit(): Promise<void> {
    if (!this.client) return;
    const [stats, auditEntries] = await Promise.all([
      this.client.invoke<DashboardStats | null>('dashboard:stats', {}).catch(() => null),
      this.client.invoke<AuditEntry[]>('audit:query', {}).catch(() => [] as AuditEntry[]),
    ]);
    this.set({ stats, auditEntries: auditEntries.slice(0, 40) });
  }

  async setDevicePermissions(
    deviceId: string,
    permissions: Partial<DevicePermissions>,
  ): Promise<{ ok: boolean; error?: string }> {
    if (!this.client) return { ok: false, error: '未连接节点' };
    const res = await this.client.invoke<{ ok: boolean; error?: string }>('device:setPermissions', {
      deviceId,
      permissions,
    });
    await this.refresh();
    return res;
  }

  // ── 会话 ──────────────────────────────────────────────────────────

  /** 订阅会话事件流（断线重连带 lastEventId 续传，§14.3）。 */
  async attachSession(sessionId: string): Promise<void> {
    if (isWebPreviewMode() && !this.client) {
      this.set({ activeSessionId: sessionId });
      return;
    }
    if (!this.client) return;
    const last =
      this.snapshot.events.length > 0
        ? this.snapshot.events[this.snapshot.events.length - 1]?.seq
        : undefined;
    await this.client.attach(sessionId, last);
    this.set({ activeSessionId: sessionId, events: [] });
  }

  closeSessionView(): void {
    this.set({ activeSessionId: null });
  }

  /** 下发任务（run:start 为幂等通道，requestId 防弱网重放）。 */
  async sendMessage(text: string): Promise<void> {
    if (!this.client || !this.snapshot.activeSessionId) return;
    await this.client.invoke(
      'run:start',
      {
        sessionId: this.snapshot.activeSessionId,
        text,
      },
      `run-${Date.now()}`,
    );
    this.set({ busy: true });
  }

  async abortRun(): Promise<void> {
    if (!this.client || !this.snapshot.activeSessionId) return;
    await this.client.invoke('engine:abort', { sessionId: this.snapshot.activeSessionId });
  }

  // ── 审批（§14.5：high 级服务端只允许 defer）────────────────────────

  async resolveApproval(ticket: ApprovalTicket, decision: 'allow' | 'deny'): Promise<void> {
    if (!this.client) {
      if (isWebPreviewMode()) {
        this.set({
          approvals: this.snapshot.approvals.map((t) =>
            t.callId === ticket.callId ? { ...t, decision } : t,
          ),
        });
      }
      return;
    }
    // 乐观更新：按钮即时反馈；服务端拒绝（如 ERR_DEFER）时回滚。
    const prev = this.snapshot.approvals;
    this.set({
      approvals: prev.map((t) => (t.callId === ticket.callId ? { ...t, decision } : t)),
    });
    try {
      await this.client.invoke('approval:resolve', {
        sessionId: ticket.sessionId,
        callId: ticket.callId,
        decision,
        risk: ticket.risk,
      });
    } catch (e) {
      this.set({ approvals: prev, error: e instanceof Error ? e.message : String(e) });
      throw e;
    }
  }

  // ── 定时任务 ──────────────────────────────────────────────────────

  async runTask(taskId: string): Promise<void> {
    if (!this.client) return;
    await this.client.invoke('task:run', { taskId });
    await this.refresh();
  }

  async setTaskEnabled(taskId: string, enabled: boolean): Promise<void> {
    if (!this.client) return;
    await this.client.invoke(enabled ? 'task:enable' : 'task:disable', { taskId });
    await this.refresh();
  }

  // ── 设备管理 ──────────────────────────────────────────────────────

  async renameDevice(deviceId: string, name: string): Promise<void> {
    if (!this.client) return;
    await this.client.invoke('device:rename', { deviceId, name });
    await this.refresh();
  }

  async revokeDevice(deviceId: string): Promise<void> {
    if (!this.client) return;
    await this.client.invoke('device:revoke', { deviceId });
    await this.refresh();
  }

  // ── 推送处理 ──────────────────────────────────────────────────────

  private handlePush(frame: RemotePush): void {
    if (frame.t === 'revoked') {
      this.transport?.close();
      this.client = null;
      this.transport = null;
      saveSaved(null);
      this.set({
        connState: 'revoked',
        connected: false,
        busy: false,
        error: `设备已被吊销：${frame.reason}`,
      });
      return;
    }
    if (frame.t !== 'push') return;

    if (frame.channel === 'engine:event') {
      this.applyEngineEvent(frame.sessionId ?? '', frame.payload);
    } else if (frame.channel === 'session:status') {
      this.applySessionStatus(frame.payload);
    } else if (frame.channel === 'canvas:updated') {
      const doc = frame.payload as CanvasDocument;
      if (doc && (!this.snapshot.activeSessionId || doc.sessionId === this.snapshot.activeSessionId)) {
        this.set({ activeCanvas: doc });
      }
    }
  }

  /** engine:event 载荷兼容两种形态：远程节点直发事件本体 / 桌面桥接包 {sessionId,event}。 */
  private applyEngineEvent(frameSessionId: string, payload: unknown): void {
    let sessionId = frameSessionId;
    let event: AgentEvent;
    if (
      payload !== null &&
      typeof payload === 'object' &&
      'event' in payload &&
      typeof (payload as { event?: { type?: unknown } }).event?.type === 'string'
    ) {
      const wrapped = payload as { sessionId?: unknown; event: AgentEvent };
      if (typeof wrapped.sessionId === 'string') sessionId = wrapped.sessionId;
      event = wrapped.event;
    } else {
      event = payload as AgentEvent;
    }

    // 事件流（仅当前订阅会话）
    if (this.snapshot.activeSessionId === sessionId) {
      const seq = Date.now();
      const events = [...this.snapshot.events, { seq, sessionId, event }];
      if (events.length > EVENTS_MAX) events.splice(0, events.length - EVENTS_MAX);
      let busy = this.snapshot.busy;
      if (event.type === 'turn.started' || event.type === 'tool.started') busy = true;
      if (
        event.type === 'task.completed' ||
        event.type === 'session.terminated' ||
        event.type === 'error'
      ) {
        busy = false;
      }
      this.set({ events, busy });
    }

    // 审批票据（tool.approval.required / subagent.approval.required）
    if (event.type === 'tool.approval.required' || event.type === 'subagent.approval.required') {
      const ticket: ApprovalTicket = {
        callId: event.type === 'subagent.approval.required' ? event.callId : event.call.id,
        sessionId,
        callName: event.call.name,
        summary: summarizeArgs(event.call.arguments),
        risk: riskFromReason(event.reason),
        decision: null,
        ts: Date.now(),
        ...(event.type === 'subagent.approval.required' ? { agentType: event.agentType } : {}),
      };
      this.set({
        approvals: [ticket, ...this.snapshot.approvals.filter((t) => t.callId !== ticket.callId)],
      });
    } else if (event.type === 'tool.approval.resolved') {
      this.set({
        approvals: this.snapshot.approvals.map((t) =>
          t.callId === event.callId ? { ...t, decision: event.decision } : t,
        ),
      });
    }
  }

  private applySessionStatus(payload: unknown): void {
    const p = payload as { sessionId?: string; state?: SessionState; usage?: TokenUsage };
    if (!p || typeof p.sessionId !== 'string' || typeof p.state !== 'string') return;
    this.set({
      sessions: this.snapshot.sessions.map((s) =>
        s.id === p.sessionId ? { ...s, state: p.state!, usage: p.usage ?? s.usage } : s,
      ),
      busy: p.state === 'running' || p.state === 'pending_approval',
    });
  }
}

export const moziClient = new MoziClientStore();

/** React 绑定：订阅单例快照并返回 store（App 与页面共用）。 */
export function useMoziClient(): MoziClientStore {
  React.useSyncExternalStore(moziClient.subscribe, moziClient.getSnapshot);
  return moziClient;
}
