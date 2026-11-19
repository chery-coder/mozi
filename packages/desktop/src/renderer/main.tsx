/**
 * 渲染进程入口（Vite）。
 */
import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { App, type MoziApi } from './App.js';

const createMockApi = (): MoziApi => {
  const listeners = new Map<string, Set<(payload: unknown) => void>>();
  const emit = (channel: string, payload: unknown) => {
    listeners.get(channel)?.forEach((fn) => fn(payload));
  };

  setTimeout(() => {
    emit('session:status', { sessionId: 'session_demo', state: { state: 'idle', turns: [] } });
  }, 100);

  return {
    versions: { app: '0.1.0', electron: '33.4.11', node: '20.10.0', chrome: '130.0' },
    invoke: async (channel: string, payload: unknown) => {
      console.log('[Mock API Invoke]', channel, payload);
      if (channel === 'config:get') {
        return {
          providers: [{ id: 'openai', model: 'gpt-5.6-sol', models: ['gpt-5.6-sol', 'GPT-6 Astra'] }],
          policyMode: 'ask',
          settings: { policyRules: [], sandboxLevel: 1, closeBehavior: 'tray', costLimits: {} },
        };
      }
      if (channel === 'session:list') {
        return [
          {
            id: 'session_demo',
            project: 'Mozi_ChatGPT_Desktop',
            title: 'ChatGPT 全景桌面端测试会话',
            updatedAt: new Date().toISOString(),
          },
        ];
      }
      if (channel === 'session:resume') {
        const sid = (payload as { sessionId?: string })?.sessionId || 'session_demo';
        setTimeout(() => emit('session:status', { sessionId: sid, state: { state: 'idle', turns: [] } }), 50);
        return { id: sid };
      }
      if (channel === 'dashboard:stats') {
        return { tokensByDay: [], toolCalls: [], approvals: { allow: 0, deny: 0 }, costByModel: [] };
      }
      if (channel === 'mcp:list') return [];
      if (channel === 'schedule:list') return [];
      if (channel === 'skills:list') return [];
      if (channel === 'workspace:listEntries') {
        return {
          ok: true,
          entries: [
            { name: 'src', path: 'src', isDir: true },
            { name: 'package.json', path: 'package.json', isDir: false },
          ],
        };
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

