/**
 * 渲染进程入口（Vite）。
 * 全局引入自托管 Geist / Geist Mono 字体包，离线与严格 CSP 下稳定加载。
 */
import '@fontsource/geist/400.css';
import '@fontsource/geist/500.css';
import '@fontsource/geist/600.css';
import '@fontsource/geist/700.css';
import '@fontsource/geist-mono/400.css';
import '@fontsource/geist-mono/500.css';

import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { App, type MoziApi } from './App.js';

const createMockApi = (): MoziApi => {
  const listeners = new Map<string, Set<(payload: unknown) => void>>();
  const emit = (channel: string, payload: unknown) => {
    listeners.get(channel)?.forEach((fn) => fn(payload));
  };

  setTimeout(() => {
    emit('session:status', { sessionId: 'session_demo', state: 'idle' });
    emit('engine:event', {
      sessionId: 'session_demo',
      event: {
        type: 'turn.started',
        ts: '2026-12-01T16:40:00.000Z',
        input: '请梳理 packages/desktop 渲染进程的主要结构，并给出组件重构建议。',
      },
    });
    emit('engine:event', {
      sessionId: 'session_demo',
      event: {
        type: 'message.completed',
        ts: '2026-12-01T16:40:02.000Z',
        message: {
          role: 'assistant',
          content: '',
          toolCalls: [
            {
              id: 'call_scan_1',
              name: 'glob',
              arguments: { pattern: 'packages/desktop/src/renderer/**/*' },
            },
          ],
        },
      },
    });
    emit('engine:event', {
      sessionId: 'session_demo',
      event: {
        type: 'tool.completed',
        ts: '2026-12-01T16:40:03.000Z',
        callId: 'call_scan_1',
        result: {
          content: '匹配到 34 个渲染层文件（App.tsx、Sidebar.tsx、SessionView.tsx 等）',
          isError: false,
          meta: { durationMs: 42 },
        },
      },
    });
    emit('engine:event', {
      sessionId: 'session_demo',
      event: {
        type: 'message.completed',
        ts: '2026-12-01T16:40:06.000Z',
        message: {
          role: 'assistant',
          content:
            '渲染层由 `App.tsx` 统一调度侧栏导航、会话视图与功能面板。\n\n```tsx\n<AppIcon name="settings" />\n```\n\n全部图标统一走 Reicon 封装，多级菜单由 `DesktopMenu` 承接。',
        },
      },
    });
    emit('engine:event', {
      sessionId: 'session_demo',
      event: {
        type: 'turn.completed',
        ts: '2026-12-01T16:40:08.000Z',
        steps: 2,
        usage: {
          inputTokens: 4280,
          outputTokens: 860,
          totalTokens: 5140,
          costUsd: 0.0184,
          model: 'gpt-5.6-sol',
        },
      },
    });
  }, 80);

  return {
    versions: { app: '0.2.0', electron: '33.4.11', node: '20.10.0', chrome: '130.0' },
    invoke: async (channel: string, payload: unknown) => {
      if (channel === 'config:get') {
        return {
          providers: [
            {
              id: 'openai',
              model: 'gpt-5.6-sol',
              models: ['gpt-5.6-sol', 'gpt-4o'],
              baseUrl: 'https://api.openai.com/v1',
              apiFormat: 'openai',
              hasApiKey: true,
              maskedKey: 'sk-••••8f2a',
            },
          ],
          policyMode: 'auto',
          settings: {
            policyRules: [
              { id: 'allow-read', match: { tool: 'read_file' }, action: 'allow' },
              { id: 'ask-shell', match: { tool: 'shell' }, action: 'ask' },
            ],
            sandboxLevel: 1,
            closeBehavior: 'tray',
            costLimits: { perSessionUsd: 5, perDayUsd: 20 },
          },
        };
      }
      if (channel === 'session:list') {
        return [
          {
            id: 'session_demo',
            project: 'mozi',
            workspace: 'd:/codex/mozi',
            model: 'gpt-5.6-sol',
            state: 'idle',
            updatedAt: '2026-12-01T16:40:08.000Z',
            usage: { inputTokens: 4280, outputTokens: 860, totalTokens: 5140 },
          },
          {
            id: 'session_review',
            project: 'mozi',
            workspace: 'd:/codex/mozi',
            model: 'gpt-4o',
            state: 'completed',
            updatedAt: '2026-12-01T14:12:00.000Z',
            usage: { inputTokens: 2100, outputTokens: 640, totalTokens: 2740 },
          },
        ];
      }
      if (channel === 'session:create') {
        return {
          id: `session_${Date.now().toString(36)}`,
          project: 'mozi',
          state: 'idle',
          updatedAt: new Date().toISOString(),
        };
      }
      if (channel === 'session:resume') {
        const sid = (payload as { sessionId?: string })?.sessionId || 'session_demo';
        setTimeout(() => emit('session:status', { sessionId: sid, state: 'idle' }), 40);
        return [];
      }
      if (channel === 'dashboard:stats') {
        return {
          tokensByDay: [
            { date: '2026-11-26', input: 12000, output: 3800 },
            { date: '2026-11-27', input: 18400, output: 5200 },
            { date: '2026-11-28', input: 9600, output: 2900 },
            { date: '2026-11-29', input: 24500, output: 7400 },
            { date: '2026-11-30', input: 16200, output: 4800 },
            { date: '2026-12-01', input: 21800, output: 6100 },
          ],
          toolCalls: [
            { name: 'read_file', count: 142 },
            { name: 'edit_file', count: 68 },
            { name: 'grep', count: 54 },
            { name: 'shell', count: 31 },
          ],
          approvals: { allow: 46, deny: 3 },
          costByModel: [
            { model: 'gpt-5.6-sol', costUsd: 1.428 },
            { model: 'gpt-4o', costUsd: 0.614 },
          ],
        };
      }
      if (channel === 'mcp:list') {
        return [
          {
            id: 'filesystem',
            transport: 'stdio',
            status: 'connected',
            toolCount: 8,
            latencyMs: 14,
            sampling: 'ask',
            trusted: true,
          },
        ];
      }
      if (channel === 'schedule:list') {
        return [
          {
            id: 'sched_daily',
            name: '每日代码质量巡检',
            cron: '0 9 * * *',
            enabled: true,
            lastStatus: 'success',
            nextRun: '2026-12-02T09:00:00.000Z',
            workspace: 'd:/codex/mozi',
          },
        ];
      }
      if (channel === 'skills:list') {
        return [
          { id: 'code-review', name: '代码审阅', description: '', source: 'builtin' },
          { id: 'git-flow', name: 'Git 工作流', description: '', source: 'builtin' },
          { id: 'test-gen', name: '测试生成', description: '', source: 'builtin' },
        ];
      }
      if (channel === 'pr:list') {
        return {
          ok: true,
          repoName: 'mozi-agent',
          prs: [
            {
              id: 128,
              title: 'feat(desktop): 重构极简客户端视觉与交互体系',
              branch: 'feat/minimal-ui',
              status: 'open',
              additions: 640,
              deletions: 310,
              changedFiles: 18,
              author: 'mozi',
              updatedAt: '2026-12-01T15:20:00.000Z',
            },
            {
              id: 124,
              title: 'fix(core): 优化工具流式状态同步',
              branch: 'fix/stream-sync',
              status: 'merged',
              additions: 112,
              deletions: 48,
              changedFiles: 5,
              author: 'mozi',
              updatedAt: '2026-11-30T11:05:00.000Z',
            },
          ],
        };
      }
      if (channel === 'remote:status') {
        return {
          enabled: true,
          mode: 'lan',
          nodeId: 'mozi-win-01',
          connectedClients: 1,
          pairingCode: '482916',
          codeExpiresAt: Date.now() + 240_000,
          activeUrl: 'ws://192.168.1.24:8787',
          urls: ['ws://192.168.1.24:8787'],
          relayConnected: false,
          devices: [
            {
              deviceId: 'ios-15pro',
              name: 'iPhone 15 Pro',
              platform: 'ios',
              pairedAt: '2026-11-29T10:30:00.000Z',
            },
          ],
        };
      }
      if (channel === 'workspace:listEntries') {
        return {
          ok: true,
          entries: [
            { name: 'src', path: 'src', isDir: true },
            { name: 'package.json', path: 'package.json', isDir: false },
          ],
        };
      }
      if (channel === 'companion:getActiveApp') {
        return {
          appName: 'VS Code',
          windowTitle: 'VS Code - App.tsx',
          activeFilePath: 'd:/codex/mozi/packages/desktop/src/renderer/App.tsx',
          selectedText: 'export function App({ api }: { api: MoziApi })',
          capturedAt: Date.now(),
        };
      }
      if (channel === 'companion:toggleMini') {
        return { mini: false };
      }
      if (channel === 'canvas:get') {
        return {
          id: 'canvas_demo',
          sessionId: 'session_demo',
          title: 'App.tsx Canvas',
          language: 'typescript',
          content:
            'export function formatGreeting(name: string): string {\n  return `Hello, ${name}`;\n}\n',
          version: 2,
          history: [
            {
              version: 1,
              timestamp: Date.now() - 60_000,
              content: 'export function formatGreeting(name) {\n  return "Hello, " + name;\n}\n',
              patchDescription: 'Initial draft',
            },
            {
              version: 2,
              timestamp: Date.now(),
              content:
                'export function formatGreeting(name: string): string {\n  return `Hello, ${name}`;\n}\n',
              patchDescription: 'Add TypeScript types',
            },
          ],
        };
      }
      if (channel === 'canvas:update') {
        const req = (payload ?? {}) as {
          sessionId?: string;
          content?: string;
          patchDescription?: string;
          title?: string;
          language?: string;
        };
        const content = req.content ?? '';
        return {
          id: 'canvas_demo',
          sessionId: req.sessionId ?? 'session_demo',
          title: req.title ?? 'App.tsx Canvas',
          language: req.language ?? 'typescript',
          content,
          version: 3,
          history: [
            {
              version: 1,
              timestamp: Date.now() - 60_000,
              content: 'export function formatGreeting(name) {\n  return "Hello, " + name;\n}\n',
              patchDescription: 'Initial draft',
            },
            {
              version: 3,
              timestamp: Date.now(),
              content,
              patchDescription: req.patchDescription ?? 'User Edit',
            },
          ],
        };
      }
      if (channel === 'canvas:applyAction') {
        return { ok: true, runId: 'run_canvas_demo' };
      }
      if (channel === 'voice:start') {
        return {
          ok: true,
          configured: false,
          error: '演示模式未配置语音 API 凭据，仅展示交互界面',
        };
      }
      if (channel === 'voice:stop') {
        return { ok: true };
      }
      return { ok: true };
    },
    on: (channel: string, listener: (payload: unknown) => void) => {
      if (!listeners.has(channel)) listeners.set(channel, new Set());
      listeners.get(channel)!.add(listener);
      return () => listeners.get(channel)?.delete(listener);
    },
  };
};

const api = window.mozi || createMockApi();
const el = document.getElementById('root');
if (el) {
  createRoot(el).render(React.createElement(App, { api }));
}

export type { MoziApi };
