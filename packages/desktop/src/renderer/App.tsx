import { LoopbackChannel } from '@mozi/protocol';
import type {
  DashboardStats,
  McpAddRequest,
  McpServerInfo,
  ProviderSummary,
  QueuedPrompt,
  ScheduleTaskInfo,
  SessionSummary,
  SkillSummary,
} from '@mozi/protocol';
import type {
  ActiveAppContext,
  AgentEvent,
  CanvasDocument,
  PolicyMode,
  PolicyRule,
  TokenUsage,
} from '@mozi/shared';
/**
 * 渲染进程根组件 — Mozi Studio
 * 苹果极简视觉体系 + Geist 字体 + Reicon 图标 + 桌面端安全三角多级菜单。
 */
import * as React from 'react';
import { UiStore } from '../shared/store.js';
import { ErrorBoundary } from './ErrorBoundary.js';
import { AnnotationOverlay } from './components/AnnotationOverlay.js';
import { AppIcon } from './components/AppIcon.js';
import { AppshotModal, type AppshotData } from './components/AppshotModal.js';
import { ArtifactViewer, type ArtifactData } from './components/ArtifactViewer.js';
import { type BrowserCaptureFn, BrowserPanel } from './components/BrowserPanel.js';
import { CanvasLayout } from './components/CanvasLayout.js';
import { Dashboard } from './components/Dashboard.js';
import { DesktopMenu, type DesktopMenuItem } from './components/DesktopMenu.js';
import { InputBar } from './components/InputBar.js';
import { MobilePanel } from './components/MobilePanel.js';
import { PluginPanel } from './components/PluginPanel.js';
import { PullRequestPanel } from './components/PullRequestPanel.js';
import { QueuePanel } from './components/QueuePanel.js';
import { QuickPromptBar } from './components/QuickPromptBar.js';
import { SchedulePanel } from './components/SchedulePanel.js';
import { SecurityPanel } from './components/SecurityPanel.js';
import { Select, type SelectOption } from './components/Select.js';
import { SessionView } from './components/SessionView.js';
import { SettingsPanel } from './components/SettingsPanel.js';
import { ShareMenu } from './components/ShareMenu.js';
import { SideChatDrawer } from './components/SideChatDrawer.js';
import { type NavTab, Sidebar } from './components/Sidebar.js';
import { type SkillInfo, SkillPanel } from './components/SkillPanel.js';
import { SubAgentPanel } from './components/SubAgentPanel.js';
import { TokenCounter } from './components/TokenCounter.js';
import { VoiceDictationBar } from './components/VoiceDictationBar.js';
import { VoiceOrb } from './components/VoiceOrb.js';
import { AppProvider, type Locale, type Theme, useApp } from './i18n.js';

export interface MoziApi {
  invoke(channel: string, payload: unknown): Promise<unknown>;
  on(channel: string, listener: (payload: unknown) => void): () => void;
  versions: { app: string; electron: string; node: string; chrome: string };
}
declare global {
  interface Window {
    mozi?: MoziApi;
  }
}

const BUILTIN_SKILLS: SkillInfo[] = [
  { id: 'code-review', name: '代码审阅', description: '', triggers: ['review'], category: 'builtin', enabled: true },
  { id: 'git-flow', name: 'Git 工作流', description: '', triggers: ['git'], category: 'builtin', enabled: true },
  { id: 'test-gen', name: '测试生成', description: '', triggers: ['test'], category: 'builtin', enabled: true },
  { id: 'refactor', name: '重构助手', description: '', triggers: ['refactor'], category: 'builtin', enabled: true },
  { id: 'debug-trace', name: '调试追踪', description: '', triggers: ['debug'], category: 'builtin', enabled: true },
  { id: 'security-scan', name: '安全扫描', description: '', triggers: ['security'], category: 'builtin', enabled: false },
  { id: 'doc-gen', name: '文档生成', description: '', triggers: ['doc'], category: 'builtin', enabled: false },
  { id: 'perf-optimize', name: '性能优化', description: '', triggers: ['perf'], category: 'builtin', enabled: false },
];

const FALLBACK_MODELS = [
  { id: 'claude-sonnet-4', label: 'Claude Sonnet 4' },
  { id: 'gpt-4o', label: 'GPT-4o' },
  { id: 'deepseek-v3', label: 'DeepSeek V3' },
  { id: 'qwen-max', label: 'Qwen Max' },
];

const PLAN_MODE_TOOLS = [
  'read_file',
  'glob',
  'grep',
  'list_dir',
  'todo_list',
  'task',
  'memory_search',
  'browser',
  'screenshot',
  'mcp_read_resource',
];

function AppInner({ api }: { api: MoziApi }): React.ReactElement {
  const ctx = useApp();
  const t = ctx?.t ?? ((k: string) => k);
  const { locale, theme, setTheme, setLocale } = ctx ?? {
    locale: 'zh' as Locale,
    theme: 'light' as Theme,
    setTheme: () => {},
    setLocale: () => {},
  };
  const store = React.useMemo(() => new UiStore(), []);
  const [state, setState] = React.useState(store.getState());
  const [nav, setNav] = React.useState<NavTab>('chat');
  const [providers, setProviders] = React.useState<ProviderSummary[]>([]);
  const [policyMode, setPolicyMode] = React.useState<PolicyMode>('auto');
  const [policyRules, setPolicyRules] = React.useState<PolicyRule[]>([]);
  const [mcpServers, setMcpServers] = React.useState<McpServerInfo[]>([]);
  const [sandboxLevel, setSandboxLevel] = React.useState<0 | 1 | 2 | 3>(1);
  const [closeBehavior, setCloseBehavior] = React.useState<'quit' | 'tray'>('tray');
  const [costLimits, setCostLimits] = React.useState<{
    perSessionUsd?: number;
    perDayUsd?: number;
  }>({});
  const [stats, setStats] = React.useState<DashboardStats>({
    tokensByDay: [],
    toolCalls: [],
    approvals: { allow: 0, deny: 0 },
    costByModel: [],
  });
  const [input, setInput] = React.useState('');
  const [attachments, setAttachments] = React.useState<
    Array<{ contentId: string; base64: string; thumbnail: string }>
  >([]);
  const [annotation, setAnnotation] = React.useState<{
    base64: string;
    width: number;
    height: number;
  } | null>(null);
  const [captureError, setCaptureError] = React.useState<string | null>(null);
  const [panelSkills, setPanelSkills] = React.useState<SkillInfo[]>(BUILTIN_SKILLS);
  const [model, setModel] = React.useState('');
  const [schedules, setSchedules] = React.useState<ScheduleTaskInfo[]>([]);
  const [scheduleRunningIds, setScheduleRunningIds] = React.useState<string[]>([]);
  const [aborting, setAborting] = React.useState(false);
  const [abortError, setAbortError] = React.useState<string | null>(null);
  const [planMode, setPlanMode] = React.useState(false);
  const [skills, setSkills] = React.useState<SkillSummary[]>([]);
  const [selectedSkills, setSelectedSkills] = React.useState<string[]>([]);
  const [selectedMcp, setSelectedMcp] = React.useState<string[]>([]);
  const [unsetWorkspaceIds, setUnsetWorkspaceIds] = React.useState<Set<string>>(new Set());
  const [browserSessions, setBrowserSessions] = React.useState<Record<string, boolean>>({});
  const browserCaptureRef = React.useRef<BrowserCaptureFn | null>(null);

  const [opMode, setOpMode] = React.useState<'chat' | 'work'>('chat');
  const [isSideChatOpen, setIsSideChatOpen] = React.useState(false);
  const [showActivityCenter, setShowActivityCenter] = React.useState(false);
  const [activeArtifact, setActiveArtifact] = React.useState<ArtifactData | null>(null);
  const [appshotData, setAppshotData] = React.useState<AppshotData | null>(null);
  const [voiceDictationMode, setVoiceDictationMode] = React.useState<'none' | 'voice' | 'dictation'>('none');
  const [quickPromptOpen, setQuickPromptOpen] = React.useState(false);
  const [activeAppCtx, setActiveAppCtx] = React.useState<ActiveAppContext>({
    appName: 'Unknown',
    windowTitle: 'Default Workspace',
    capturedAt: Date.now(),
  });
  const [canvasOpen, setCanvasOpen] = React.useState(false);
  const [canvasDoc, setCanvasDoc] = React.useState<CanvasDocument | null>(null);
  const [voiceOrbOpen, setVoiceOrbOpen] = React.useState(false);
  const [voiceListening, setVoiceListening] = React.useState(false);
  const [voiceTranscript, setVoiceTranscript] = React.useState('');
  const [voiceStatus, setVoiceStatus] = React.useState<string | undefined>(undefined);

  const openQuickPrompt = React.useCallback(async () => {
    setQuickPromptOpen(true);
    try {
      const ctx = (await api.invoke('companion:getActiveApp', {})) as ActiveAppContext;
      if (ctx) setActiveAppCtx(ctx);
    } catch {
      // ignore probe failure
    }
  }, [api]);

  const toggleCanvas = React.useCallback(async () => {
    const next = !canvasOpen;
    setCanvasOpen(next);
    if (next && state.activeSessionId) {
      const existing = (await api.invoke('canvas:get', {
        sessionId: state.activeSessionId,
      })) as CanvasDocument | null;
      if (existing) {
        setCanvasDoc(existing);
      } else {
        const created = (await api.invoke('canvas:update', {
          sessionId: state.activeSessionId,
          content: '// 在此编辑代码或选中片段触发 AI 局部重构\n',
          patchDescription: 'Initial Canvas',
          title: 'Workspace Canvas',
          language: 'typescript',
        })) as CanvasDocument;
        setCanvasDoc(created);
      }
    }
  }, [api, canvasOpen, state.activeSessionId]);

  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && e.code === 'Space') {
        e.preventDefault();
        void openQuickPrompt();
      } else if (e.altKey && e.key === '1') {
        e.preventDefault();
        setOpMode('chat');
      } else if (e.altKey && e.key === '2') {
        e.preventDefault();
        setOpMode('work');
      } else if (e.ctrlKey && e.altKey && (e.key === 'u' || e.key === 'U')) {
        e.preventDefault();
        setShowActivityCenter((prev) => !prev);
      } else if (e.ctrlKey && e.altKey && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        setIsSideChatOpen((prev) => !prev);
      } else if (e.ctrlKey && e.shiftKey && (e.key === 'm' || e.key === 'M')) {
        e.preventDefault();
        void api.invoke('companion:toggleMini', {});
      } else if (e.ctrlKey && e.shiftKey && (e.key === 'v' || e.key === 'V')) {
        e.preventDefault();
        setVoiceOrbOpen((prev) => !prev);
      } else if (e.ctrlKey && e.shiftKey && (e.key === 'd' || e.key === 'D')) {
        e.preventDefault();
        setVoiceDictationMode((prev) => (prev === 'dictation' ? 'none' : 'dictation'));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [api, openQuickPrompt]);

  React.useEffect(() => store.subscribe(setState), [store]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: 全局稳定订阅
  React.useEffect(() => {
    const offEvent = api.on('engine:event', (p) => {
      store.apply(
        (p as { sessionId: string; event: never }).sessionId,
        (p as { event: never }).event,
      );
      scheduleStatsRefresh();
    });
    const offStatus = api.on('session:status', (p) =>
      store.status((p as { sessionId: string }).sessionId, (p as { state: never }).state),
    );
    const offQueue = api.on('session:queue', (p) =>
      store.queue(
        (p as { sessionId: string }).sessionId,
        (p as { items: QueuedPrompt[] }).items,
      ),
    );
    const offSched = api.on('schedule:changed', () => void refreshSchedules());
    const offHotkey = api.on('companion:hotkey', (p) => {
      const payload = p as { action?: string };
      if (payload?.action === 'quick_prompt') {
        void openQuickPrompt();
      }
    });
    void refresh();
    return () => {
      offEvent();
      offStatus();
      offQueue();
      offSched();
      offHotkey();
    };
  }, []);

  const refreshStats = async (): Promise<void> => {
    const dash = (await api.invoke('dashboard:stats', {})) as DashboardStats;
    setStats(
      dash ?? { tokensByDay: [], toolCalls: [], approvals: { allow: 0, deny: 0 }, costByModel: [] },
    );
  };

  const statsTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduleStatsRefresh = (): void => {
    if (statsTimer.current) clearTimeout(statsTimer.current);
    statsTimer.current = setTimeout(() => {
      void refreshStats();
    }, 400);
  };
  React.useEffect(
    () => () => {
      if (statsTimer.current) clearTimeout(statsTimer.current);
    },
    [],
  );

  const refresh = async (): Promise<void> => {
    const sessions = (await api.invoke('session:list', {})) as SessionSummary[];
    store.setSessions(sessions);
    const cfg = (await api.invoke('config:get', {})) as {
      providers: ProviderSummary[];
      policyMode: PolicyMode;
      settings: Record<string, unknown>;
    };
    setProviders(cfg.providers);
    if (cfg.providers.length > 0 && !model) {
      const first = cfg.providers[0]!;
      setModel(`${first.id}::${first.models?.[0] ?? first.model}`);
    } else if (cfg.providers.length === 0 && !model) {
      setModel(FALLBACK_MODELS[0]!.id);
    }
    setPolicyMode(cfg.policyMode);
    setPolicyRules((cfg.settings.policyRules as PolicyRule[]) ?? []);
    setSandboxLevel((cfg.settings.sandboxLevel as 0 | 1 | 2 | 3) ?? 1);
    setCloseBehavior((cfg.settings.closeBehavior as 'quit' | 'tray') ?? 'tray');
    setCostLimits(
      (cfg.settings.costLimits as { perSessionUsd?: number; perDayUsd?: number }) ?? {},
    );
    setMcpServers((await api.invoke('mcp:list', {})) as McpServerInfo[]);
    setSchedules(((await api.invoke('schedule:list', {})) as ScheduleTaskInfo[]) ?? []);
    await refreshStats();
  };

  const refreshSchedules = async (): Promise<void> => {
    setSchedules(((await api.invoke('schedule:list', {})) as ScheduleTaskInfo[]) ?? []);
  };

  const activeView = state.activeSessionId ? state.views[state.activeSessionId] : undefined;
  const activeStateString: string = React.useMemo(() => {
    if (!activeView?.state) return 'idle';
    if (typeof activeView.state === 'string') return activeView.state;
    if (typeof activeView.state === 'object' && 'state' in (activeView.state as Record<string, unknown>)) {
      return String((activeView.state as { state: unknown }).state || 'idle');
    }
    return 'idle';
  }, [activeView?.state]);
  const activeUsage: TokenUsage | undefined = activeView?.usage;
  const activeSession = state.sessions.find((s) => s.id === state.activeSessionId);

  const browserOpen = state.activeSessionId
    ? Boolean(browserSessions[state.activeSessionId])
    : false;

  const toggleBrowser = (): void => {
    const sid = state.activeSessionId;
    if (!sid) return;
    setBrowserSessions((prev) => ({ ...prev, [sid]: !prev[sid] }));
  };

  React.useEffect(() => {
    if (!state.activeSessionId) return undefined;
    void api
      .invoke('skills:list', { sessionId: state.activeSessionId })
      .then((r) => setSkills((r as SkillSummary[]) ?? []))
      .catch(() => setSkills([]));
    return undefined;
  }, [state.activeSessionId, api]);

  const newSession = async (): Promise<void> => {
    const created = (await api.invoke('session:create', {})) as SessionSummary;
    store.setActive(created.id);
    setNav('chat');
    setUnsetWorkspaceIds((prev) => new Set(prev).add(created.id));
    void refresh();
  };

  const pickWorkspaceForSession = async (): Promise<void> => {
    const sessionId = state.activeSessionId;
    if (!sessionId) return;
    const picked = (await api.invoke('workspace:pick', {})) as {
      ok: boolean;
      path?: string;
      canceled?: boolean;
      error?: string;
    };
    if (!picked.ok || picked.canceled || !picked.path) {
      if (picked.error) setAbortError(picked.error);
      return;
    }
    setUnsetWorkspaceIds((prev) => {
      const next = new Set(prev);
      next.delete(sessionId);
      return next;
    });
    const r = (await api.invoke('session:setWorkspace', {
      sessionId,
      workspaceRoot: picked.path,
    })) as { ok: boolean; error?: string };
    if (!r.ok) {
      setAbortError(r.error ?? '切换工作区失败');
      return;
    }
    void refresh();
  };

  const abortRun = async (): Promise<void> => {
    const sessionId = state.activeSessionId;
    if (!sessionId || aborting) return;
    setAborting(true);
    setAbortError(null);
    try {
      const r = (await api.invoke('engine:abort', { sessionId })) as { ok: boolean };
      if (!r.ok) setAbortError(t('chat.abort.notRunning'));
    } catch (e) {
      setAbortError(e instanceof Error ? e.message : String(e));
    } finally {
      setAborting(false);
    }
  };

  const send = async (finalText: string): Promise<void> => {
    if (!finalText.trim() || !state.activeSessionId) return;
    if (providers.length === 0) {
      setAbortError(t('chat.send.noProvider'));
      return;
    }
    const sep = model.indexOf('::');
    const modelName = sep >= 0 ? model.slice(sep + 2) : model;
    if (!modelName) {
      setAbortError(t('chat.send.noModel'));
      return;
    }
    setInput('');
    setAttachments([]);
    const overrides: Record<string, unknown> = { models: { executor: modelName } };

    let text = finalText;
    if (planMode) {
      text = `[计划模式] 请先阅读相关文件并制定详细实施计划（步骤、涉及文件、风险），不要执行任何修改操作；把计划列出来等用户确认后再执行。\n\n${text}`;
      overrides.policy = { mode: 'readonly', rules: [] };
      overrides.enabledTools = PLAN_MODE_TOOLS;
    }
    const activeSkills = skills.filter((s) => selectedSkills.includes(s.id));
    if (activeSkills.length > 0) {
      const lines = activeSkills.map(
        (s) =>
          `- ${s.name}${s.source ? `（${s.source}）` : ''}`,
      );
      text += `\n\n[已启用技能]\n${lines.join('\n')}`;
    }
    const activeMcp = mcpServers.filter((m) => selectedMcp.includes(m.id));
    if (activeMcp.length > 0) {
      text += `\n\n[已启用 MCP 服务] ${activeMcp.map((m) => m.id).join(', ')}`;
    }
    await api.invoke('run:start', { sessionId: state.activeSessionId, text, overrides });
  };

  const captureAndAnnotate = async (): Promise<void> => {
    setCaptureError(null);
    if (browserCaptureRef.current) {
      try {
        const shot = await browserCaptureRef.current();
        if (shot) {
          setAnnotation({ base64: shot.base64, width: shot.width, height: shot.height });
          return;
        }
        setCaptureError(t('chat.screenshot.failed'));
        return;
      } catch (e) {
        setCaptureError(e instanceof Error ? e.message : t('chat.screenshot.failed'));
        return;
      }
    }
    try {
      const r = (await api.invoke('browser:capture', {})) as {
        base64?: string;
        width?: number;
        height?: number;
        error?: string;
      };
      if (r.base64) {
        setAnnotation({ base64: r.base64, width: r.width || 1200, height: r.height || 800 });
        return;
      }
      setCaptureError(r.error ?? t('chat.screenshot.failed'));
    } catch (e) {
      setCaptureError(e instanceof Error ? e.message : t('chat.screenshot.failed'));
    }
  };

  const onAnnotationConfirm = async (b64: string): Promise<void> => {
    const result = (await api.invoke('browser:saveAnnotated', {
      base64: b64,
      sessionId: state.activeSessionId,
    })) as { ok: boolean; contentId: string };
    if (result.ok)
      setAttachments((prev) => [
        ...prev,
        { contentId: result.contentId, base64: b64, thumbnail: `data:image/png;base64,${b64}` },
      ]);
    setAnnotation(null);
  };

  const modelSelectOptions: SelectOption[] =
    providers.length > 0
      ? providers.flatMap((p) =>
          (p.models ?? [p.model]).map((m) => ({
            value: `${p.id}::${m}`,
            label: p.autoRoute ? t('chat.model.autoRoute') : m,
            group: p.id,
          })),
        )
      : FALLBACK_MODELS.map((m) => ({ value: m.id, label: m.label }));

  // 顶栏多级桌面菜单（支持开启延时、关闭延时、安全三角区）
  const quickMenuItems: DesktopMenuItem[] = [
    {
      id: 'tools-sub',
      label: '工作区工具',
      icon: 'sliders',
      children: [
        {
          id: 'side-chat',
          label: '侧边对话',
          icon: 'sidebarRight',
          active: isSideChatOpen,
          checked: isSideChatOpen,
          onSelect: () => setIsSideChatOpen((prev) => !prev),
        },
        {
          id: 'activity',
          label: '活动中心',
          icon: 'activity',
          active: showActivityCenter,
          checked: showActivityCenter,
          onSelect: () => setShowActivityCenter((prev) => !prev),
        },
        {
          id: 'voice',
          label: '实时语音',
          icon: 'mic',
          active: voiceDictationMode === 'voice',
          checked: voiceDictationMode === 'voice',
          onSelect: () => setVoiceDictationMode((prev) => (prev === 'voice' ? 'none' : 'voice')),
        },
        ...(state.activeSessionId
          ? [
              {
                id: 'browser',
                label: '内置浏览器',
                icon: 'globe' as const,
                active: browserOpen,
                checked: browserOpen,
                onSelect: () => toggleBrowser(),
              },
            ]
          : []),
      ],
    },
    {
      id: 'theme-sub',
      label: '外观',
      icon: theme === 'dark' ? 'moon' : 'sun',
      children: [
        {
          id: 'theme-light',
          label: t('theme.light'),
          icon: 'sun',
          active: theme === 'light',
          checked: theme === 'light',
          onSelect: () => setTheme('light'),
        },
        {
          id: 'theme-dark',
          label: t('theme.dark'),
          icon: 'moon',
          active: theme === 'dark',
          checked: theme === 'dark',
          onSelect: () => setTheme('dark'),
        },
        {
          id: 'theme-contrast',
          label: t('theme.contrast'),
          icon: 'eye',
          active: theme === 'contrast',
          checked: theme === 'contrast',
          onSelect: () => setTheme('contrast'),
        },
      ],
    },
    {
      id: 'lang-sub',
      label: '语言',
      icon: 'globe',
      children: [
        {
          id: 'lang-zh',
          label: '简体中文',
          active: locale === 'zh',
          checked: locale === 'zh',
          onSelect: () => setLocale('zh'),
        },
        {
          id: 'lang-en',
          label: 'English',
          active: locale === 'en',
          checked: locale === 'en',
          onSelect: () => setLocale('en'),
        },
      ],
    },
    {
      id: 'companion-sub',
      label: '伴侣与画板',
      icon: 'code',
      children: [
        {
          id: 'open-quick-prompt',
          label: '伴侣浮窗 (Alt+Space)',
          onSelect: () => void openQuickPrompt(),
        },
        {
          id: 'toggle-canvas',
          label: canvasOpen ? '关闭 Canvas 画板' : '打开 Canvas 画板',
          checked: canvasOpen,
          onSelect: () => void toggleCanvas(),
        },
        {
          id: 'toggle-voice-orb',
          label: '语音伴随 (Ctrl+Shift+V)',
          checked: voiceOrbOpen,
          onSelect: () => setVoiceOrbOpen((prev) => !prev),
        },
        {
          id: 'toggle-mini',
          label: '贴边置顶模式 (Ctrl+Shift+M)',
          onSelect: () => void api.invoke('companion:toggleMini', {}),
        },
      ],
    },
    {
      id: 'open-settings',
      label: t('nav.settings'),
      icon: 'settings',
      active: nav === 'settings',
      onSelect: () => setNav('settings'),
    },
  ];

  const workspaceLabel = activeSession?.workspace
    ? activeSession.workspace.split(/[/\\]/).pop() || activeSession.workspace
    : 'mozi';

  return (
    <div className="app">
      <Sidebar
        sessions={state.sessions}
        {...(state.activeSessionId ? { activeSessionId: state.activeSessionId } : {})}
        activeNav={nav}
        onNavChange={setNav}
        onSelect={(id) => {
          void api.invoke('session:resume', { sessionId: id });
          store.setActive(id);
          setNav('chat');
        }}
        onNew={() => void newSession()}
        onDelete={(id) => void api.invoke('session:delete', { sessionId: id }).then(refresh)}
        onFork={(id) => void api.invoke('session:fork', { sessionId: id }).then(refresh)}
      />

      <main className="main-stage">
        <header className="top-bar intent-host">
          <div className="header-left">
            <button
              type="button"
              className="workspace-trigger"
              onClick={() => void pickWorkspaceForSession()}
              title={activeSession?.workspace}
            >
              <AppIcon name="folder" />
              <span className="workspace-trigger-name">{workspaceLabel}</span>
            </button>

            <div className="segmented-group" role="tablist" aria-label="Mode">
              <button
                type="button"
                role="tab"
                aria-selected={opMode === 'chat'}
                className={`segmented-btn${opMode === 'chat' ? ' active' : ''}`}
                onClick={() => setOpMode('chat')}
              >
                Chat
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={opMode === 'work'}
                className={`segmented-btn${opMode === 'work' ? ' active' : ''}`}
                onClick={() => setOpMode('work')}
              >
                Work
              </button>
            </div>
          </div>

          <div className="header-right">
            <Select
              alignRight
              style={{ minWidth: 180, maxWidth: 260 }}
              value={model}
              placeholder={t('chat.model.placeholder')}
              options={modelSelectOptions}
              onChange={(v) => setModel(v)}
            />

            <TokenCounter
              {...(activeUsage ? { usage: activeUsage } : {})}
              running={activeStateString === 'running'}
              {...(costLimits.perSessionUsd ? { costLimitUsd: costLimits.perSessionUsd } : {})}
            />

            {nav === 'chat' && state.activeSessionId ? (
              <div className="intent-actions">
                <ShareMenu
                  api={api}
                  items={activeView?.items ?? []}
                  title={activeSession?.project ?? t('tab.chat')}
                />
              </div>
            ) : null}

            <DesktopMenu
              items={quickMenuItems}
              align="right"
              placement="bottom"
              submenuSide="left"
              ariaLabel="菜单"
              triggerTitle="菜单"
              triggerClassName="btn-icon"
              trigger={<AppIcon name="more" />}
            />
          </div>
        </header>

        <div className="content">
          {nav === 'chat' && activeView ? (
            browserOpen ? (
              <div className="chat-split">
                <div className="chat-split-main">
                  <SessionView
                    api={api}
                    view={activeView}
                    onResolveApproval={(callId, decision, opts) => {
                      void api.invoke('approval:resolve', {
                        sessionId: state.activeSessionId,
                        callId,
                        decision,
                        ...(opts?.onceForSession ? { onceForSession: true } : {}),
                      });
                    }}
                  />
                </div>
                <BrowserPanel
                  api={api}
                  sessionId={state.activeSessionId!}
                  onClose={() =>
                    setBrowserSessions((prev) => ({ ...prev, [state.activeSessionId!]: false }))
                  }
                  captureRef={browserCaptureRef}
                  onCapture={() => void captureAndAnnotate()}
                  captureError={captureError}
                  onDismissCaptureError={() => setCaptureError(null)}
                />
              </div>
            ) : canvasOpen && canvasDoc ? (
              <CanvasLayout
                document={canvasDoc}
                onClose={() => setCanvasOpen(false)}
                onUpdateContent={(content, description) => {
                  if (!state.activeSessionId) return;
                  void api
                    .invoke('canvas:update', {
                      sessionId: state.activeSessionId,
                      content,
                      patchDescription: description,
                    })
                    .then((updated) => {
                      if (updated) setCanvasDoc(updated as CanvasDocument);
                    });
                }}
                onAiAction={(action, selectedText) => {
                  if (!state.activeSessionId) return;
                  void api.invoke('canvas:applyAction', {
                    sessionId: state.activeSessionId,
                    action,
                    selectedText,
                  });
                }}
              >
                <SessionView
                  api={api}
                  view={activeView}
                  onResolveApproval={(callId, decision, opts) => {
                    void api.invoke('approval:resolve', {
                      sessionId: state.activeSessionId,
                      callId,
                      decision,
                      ...(opts?.onceForSession ? { onceForSession: true } : {}),
                    });
                  }}
                />
              </CanvasLayout>
            ) : (
              <SessionView
                api={api}
                view={activeView}
                onResolveApproval={(callId, decision, opts) => {
                  void api.invoke('approval:resolve', {
                    sessionId: state.activeSessionId,
                    callId,
                    decision,
                    ...(opts?.onceForSession ? { onceForSession: true } : {}),
                  });
                }}
              />
            )
          ) : null}

          {nav === 'chat' && !activeView ? (
            <div className="empty-state">
              <AppIcon name="message" />
              <div className="empty-state-title">{t('session.empty.title')}</div>
            </div>
          ) : null}

          {nav === 'subagents' && state.activeSessionId ? (
            <SubAgentPanel
              parentSessionId={state.activeSessionId}
              nodes={activeView?.subagents ?? []}
              loadSubSession={async (sid) =>
                ((await api.invoke('session:resume', {
                  sessionId: sid,
                })) as unknown as AgentEvent[]) ?? []
              }
            />
          ) : null}

          {nav === 'subagents' && !state.activeSessionId ? (
            <div className="empty-state">
              <AppIcon name="cpu" />
              <div className="empty-state-title">{t('subagent.empty.title')}</div>
            </div>
          ) : null}

          {nav === 'skills' ? (
            <SkillPanel
              skills={panelSkills}
              onToggle={(id) =>
                setPanelSkills((p) =>
                  p.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s)),
                )
              }
              onImport={(fp) => {
                const n = fp.split(/[\\/]/).pop()?.replace(/\.json$/, '') ?? 'imported';
                setPanelSkills((p) => [
                  ...p,
                  {
                    id: `imp-${Date.now().toString(36)}`,
                    name: n,
                    description: '',
                    triggers: [n],
                    category: 'imported',
                    enabled: true,
                    source: fp,
                  },
                ]);
              }}
              onImportJson={(j) => {
                const d = JSON.parse(j);
                setPanelSkills((p) => [
                  ...p,
                  {
                    id: `imp-${Date.now().toString(36)}`,
                    name: d.name ?? 'unnamed',
                    description: d.description ?? '',
                    triggers: d.triggers ?? [],
                    category: 'imported',
                    enabled: true,
                    source: 'json',
                    version: d.version,
                  },
                ]);
              }}
              onDelete={(id) => setPanelSkills((p) => p.filter((s) => s.id !== id))}
            />
          ) : null}

          {nav === 'pulls' ? (
            <PullRequestPanel
              api={api}
              activeWorkspace={activeSession?.workspace}
              workspaces={Array.from(
                new Set(
                  state.sessions
                    .map((s) => s.workspace)
                    .filter((w): w is string => Boolean(w)),
                ),
              ).map((w) => ({
                path: w,
                label: w.split(/[/\\]/).pop() || w,
              }))}
              onPickWorkspace={() => void pickWorkspaceForSession()}
            />
          ) : null}

          {nav === 'schedule' ? (
            <SchedulePanel
              tasks={schedules}
              runningIds={scheduleRunningIds}
              onCreate={async (req) => {
                const r = (await api.invoke('schedule:create', req)) as {
                  ok: boolean;
                  error?: string;
                };
                if (r.ok) await refreshSchedules();
                return r;
              }}
              onToggle={(id) =>
                void api.invoke('schedule:toggle', { id }).then(() => refreshSchedules())
              }
              onDelete={(id) =>
                void api.invoke('schedule:delete', { id }).then(() => refreshSchedules())
              }
              onRunNow={(id) => {
                setScheduleRunningIds((p) => [...p, id]);
                void api
                  .invoke('schedule:runNow', { id })
                  .then(() => refreshSchedules())
                  .finally(() => setScheduleRunningIds((p) => p.filter((x) => x !== id)));
              }}
              onPickWorkspace={async () => {
                const r = (await api.invoke('workspace:pick', {})) as {
                  ok: boolean;
                  path?: string;
                  canceled?: boolean;
                };
                return r.ok && !r.canceled && r.path ? r.path : null;
              }}
            />
          ) : null}

          {nav === 'plugins' ? (
            <PluginPanel
              mcpServers={mcpServers}
              onMcpRestart={(id) => void api.invoke('mcp:restart', { id }).then(refresh)}
              onMcpRemove={(id) => void api.invoke('mcp:remove', { id }).then(refresh)}
              onMcpAdd={async (req) => {
                const r = (await api.invoke('mcp:add', req)) as { ok: boolean; error?: string };
                void refresh();
                return r;
              }}
            />
          ) : null}

          {nav === 'security' ? (
            <SecurityPanel
              sandboxLevel={sandboxLevel}
              policyMode={policyMode}
              approvalStats={stats.approvals}
              onSetSandboxLevel={(lvl) => {
                setSandboxLevel(lvl);
                void api.invoke('config:set', { patch: { sandboxLevel: lvl } });
              }}
            />
          ) : null}

          {nav === 'mobile' ? <MobilePanel api={api} /> : null}
          {nav === 'dashboard' ? <Dashboard stats={stats} /> : null}
          {nav === 'settings' ? (
            <SettingsPanel
              providers={providers}
              policyMode={policyMode}
              policyRules={policyRules}
              mcpServers={mcpServers}
              sandboxLevel={sandboxLevel}
              costLimits={costLimits}
              closeBehavior={closeBehavior}
              onSetCloseBehavior={(b) => {
                setCloseBehavior(b);
                void api.invoke('config:set', { patch: { closeBehavior: b } });
              }}
              onSetProviderKey={(id, secret) =>
                void api
                  .invoke('config:set', { patch: { pendingKey: { id, secret } } })
                  .then(refresh)
              }
              onTestProvider={async (id) =>
                (await api.invoke('config:testProvider', { providerId: id })) as {
                  ok: boolean;
                  latencyMs?: number;
                  error?: string;
                }
              }
              onAddProvider={async (req) => {
                const r = (await api.invoke('provider:add', req)) as {
                  ok: boolean;
                  error?: string;
                };
                void refresh();
                return r;
              }}
              onRemoveProvider={(id) => void api.invoke('provider:remove', { id }).then(refresh)}
              onUpdateProvider={async (req) => {
                const r = (await api.invoke('provider:update', req)) as {
                  ok: boolean;
                  error?: string;
                };
                void refresh();
                return r;
              }}
              onFetchModels={async (req) =>
                (await api.invoke('provider:models', req)) as {
                  ok: boolean;
                  models?: string[];
                  error?: string;
                }
              }
              onSetPolicyMode={(m) => {
                setPolicyMode(m);
                void api.invoke('config:set', { patch: { policyMode: m } });
              }}
              onSetPolicyRules={(r) => {
                setPolicyRules(r);
                void api.invoke('config:set', { patch: { policyRules: r } });
              }}
              onSetSandboxLevel={(l) => {
                setSandboxLevel(l);
                void api.invoke('config:set', { patch: { sandboxLevel: l } });
              }}
              onSetCostLimits={(lim) => {
                setCostLimits(lim);
                void api.invoke('config:set', { patch: { costLimits: lim } });
              }}
              onMcpAdd={async (req) => {
                const r = (await api.invoke('mcp:add', req)) as { ok: boolean; error?: string };
                void refresh();
                return r;
              }}
              onMcpRemove={(id) => void api.invoke('mcp:remove', { id }).then(refresh)}
              onMcpRestart={(id) => void api.invoke('mcp:restart', { id }).then(refresh)}
              onMcpGetConfig={async () =>
                (await api.invoke('mcp:getConfig', {})) as {
                  ok: boolean;
                  servers?: McpAddRequest[];
                  error?: string;
                }
              }
              onMcpSetConfig={async (servers) => {
                const r = (await api.invoke('mcp:setConfig', { servers })) as {
                  ok: boolean;
                  errors?: Array<{ index: number; error: string }>;
                  error?: string;
                };
                void refresh();
                return r;
              }}
            />
          ) : null}
        </div>

        {nav === 'chat' && activeView ? (
          <div className={`chat-dock-wrap${!browserOpen ? ' has-side' : ''}`}>
            <QueuePanel
              api={api}
              sessionId={state.activeSessionId!}
              queue={activeView.queue ?? []}
            />
            <InputBar
              api={api}
              sessionId={state.activeSessionId!}
              workspaceRoot={activeSession?.workspace}
              workspaceLabel={activeSession?.project}
              workspaceUnset={unsetWorkspaceIds.has(state.activeSessionId ?? '')}
              onPickWorkspace={() => void pickWorkspaceForSession()}
              input={input}
              setInput={setInput}
              send={(finalText) => void send(finalText)}
              aborting={aborting}
              canAbort={activeStateString === 'running' || activeStateString === 'pending_approval'}
              abort={() => void abortRun()}
              attachments={attachments}
              removeAttachment={(contentId) =>
                setAttachments((p) => p.filter((x) => x.contentId !== contentId))
              }
              abortError={abortError}
              dismissAbortError={() => setAbortError(null)}
              policyMode={policyMode}
              onPolicyModeChange={(m) => {
                setPolicyMode(m);
                void api.invoke('config:set', { patch: { policyMode: m } });
              }}
              planMode={planMode}
              onPlanModeChange={setPlanMode}
              skills={skills}
              selectedSkills={selectedSkills}
              onToggleSkill={(id) =>
                setSelectedSkills((prev) =>
                  prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
                )
              }
              mcpServers={mcpServers}
              selectedMcp={selectedMcp}
              onToggleMcp={(id) =>
                setSelectedMcp((prev) =>
                  prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
                )
              }
            />
          </div>
        ) : null}

        {annotation ? (
          <AnnotationOverlay
            screenshotBase64={annotation.base64}
            width={annotation.width}
            height={annotation.height}
            onConfirm={(b) => void onAnnotationConfirm(b)}
            onCancel={() => setAnnotation(null)}
          />
        ) : null}

        <SideChatDrawer
          isOpen={isSideChatOpen}
          onClose={() => setIsSideChatOpen(false)}
        />

        <ArtifactViewer
          artifact={activeArtifact}
          onClose={() => setActiveArtifact(null)}
          onAddComment={(id, text, area) => {
            setActiveArtifact((prev) =>
              prev
                ? {
                    ...prev,
                    comments: [
                      ...(prev.comments || []),
                      { id: `c_${Date.now()}`, text, lineOrArea: area },
                    ],
                  }
                : null,
            );
          }}
        />

        <AppshotModal
          isOpen={Boolean(appshotData)}
          appshot={appshotData}
          onClose={() => setAppshotData(null)}
          onSendToSession={(appshot, prompt) => {
            void send(`[Appshot: ${appshot.windowTitle}]\n${prompt}`);
          }}
        />

        <VoiceDictationBar
          mode={voiceDictationMode}
          onClose={() => setVoiceDictationMode('none')}
          onDictationResult={(text) => {
            setInput((prev) => `${prev} ${text}`);
          }}
        />

        {quickPromptOpen ? (
          <QuickPromptBar
            activeApp={activeAppCtx}
            onClose={() => setQuickPromptOpen(false)}
            onSubmit={(prompt, ctx) => {
              setQuickPromptOpen(false);
              const ctxHeader =
                ctx.selectedText || ctx.activeFilePath
                  ? `[Active App: ${ctx.appName}${ctx.activeFilePath ? ` - ${ctx.activeFilePath}` : ''}]\n${
                      ctx.selectedText ? `\`\`\`\n${ctx.selectedText}\n\`\`\`\n` : ''
                    }`
                  : '';
              void send(`${ctxHeader}${prompt}`);
            }}
          />
        ) : null}

        {voiceOrbOpen ? (
          <div
            className="voice-modal-backdrop"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setVoiceOrbOpen(false);
                setVoiceListening(false);
                void api.invoke('voice:stop', {});
              }
            }}
          >
            <div className="voice-modal-sheet" role="dialog" aria-modal="true" aria-label="语音伴随">
              <VoiceOrb
                isListening={voiceListening}
                isSpeaking={false}
                transcript={voiceTranscript}
                statusMessage={voiceStatus}
                onInterrupt={() => setVoiceListening(false)}
                onClose={() => {
                  setVoiceOrbOpen(false);
                  setVoiceListening(false);
                  void api.invoke('voice:stop', {});
                }}
                onToggleVoice={() => {
                  if (!voiceListening) {
                    void api.invoke('voice:start', {}).then((res) => {
                      const r = res as { ok: boolean; configured?: boolean; error?: string };
                      setVoiceListening(true);
                      setVoiceStatus(r.error ?? (r.configured ? '已连接云端语音服务' : undefined));
                    });
                  } else {
                    setVoiceListening(false);
                    void api.invoke('voice:stop', {});
                  }
                }}
                onAudioCaptured={(audioBase64, mimeType) => {
                  void api.invoke('voice:transcribe', { audioBase64, mimeType }).then((res) => {
                    const r = res as { ok: boolean; text?: string; error?: string };
                    if (r.ok && r.text) {
                      setVoiceTranscript(r.text);
                      setInput((prev) => (prev ? `${prev} ${r.text}` : r.text!));
                    } else if (r.error) {
                      setVoiceStatus(r.error);
                    }
                  });
                }}
              />
            </div>
          </div>
        ) : null}

        {showActivityCenter ? (
          <div className="side-drawer">
            <div className="drawer-head">
              <h2 className="drawer-title">活动中心</h2>
              <button
                type="button"
                className="btn-icon"
                onClick={() => setShowActivityCenter(false)}
                aria-label="关闭"
              >
                <AppIcon name="x" />
              </button>
            </div>
            <div className="drawer-body">
              <div className="flat-row">
                <div className="flat-row-text">
                  <div className="flat-row-title">{opMode === 'work' ? 'Work' : 'Chat'}</div>
                  <div className="flat-row-meta">{t(`status.${activeStateString}`)}</div>
                </div>
                {activeStateString === 'running' ? <span className="status-indicator" /> : null}
              </div>
              <div className="flat-row">
                <div className="flat-row-text">
                  <div className="flat-row-title">{t('sched.title')}</div>
                  <div className="flat-row-meta">{schedules.length}</div>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </main>
    </div>
  );
}

export function App({ api }: { api: MoziApi }): React.ReactElement {
  return (
    <ErrorBoundary>
      <AppProvider>
        <AppInner api={api} />
      </AppProvider>
    </ErrorBoundary>
  );
}

export function createClient(api: MoziApi): LoopbackChannel {
  const bus = new LoopbackChannel();
  void api;
  return bus;
}
