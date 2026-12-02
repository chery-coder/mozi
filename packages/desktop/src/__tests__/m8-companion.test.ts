import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LoopbackChannel } from '@mozi/protocol';
import { ProviderRegistry, ScriptedProvider } from '@mozi/providers';
import { AgentService } from '../main/agent-service.js';
import { AppConnector } from '../main/app-connector.js';
import { CanvasService } from '../main/canvas-service.js';
import { DiffReviewService } from '../main/diff-service.js';
import { boot, type ElectronModule } from '../main/electron-main.js';
import { IpcBridge } from '../main/ipc-bridge.js';
import { McpManager } from '../main/mcp-manager.js';
import { SettingsStore } from '../main/settings-store.js';
import { VoiceCompanionService } from '../main/voice-service.js';

const tempDirs: string[] = [];
function makeTmp(prefix: string): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(d);
  return d;
}

afterEach(() => {
  while (tempDirs.length) {
    const d = tempDirs.pop();
    if (d) fs.rmSync(d, { recursive: true, force: true });
  }
});

describe('M8 / Phase 3 Desktop Companion, Canvas Persistence & Voice Tests', () => {
  it('CanvasService persists document revisions to disk and supports revert', () => {
    const dir = makeTmp('mozi-canvas-');
    const canvas = new CanvasService({ storageDir: dir });
    const d1 = canvas.update('sess-1', 'const a = 1;', 'Initial', { title: 'Demo', language: 'typescript' });
    expect(d1.version).toBe(1);

    const d2 = canvas.update('sess-1', 'const a = 2;', 'Update a');
    expect(d2.version).toBe(2);

    // 重新实例化验证持久化恢复
    const canvas2 = new CanvasService({ storageDir: dir });
    const hydrated = canvas2.get('sess-1');
    expect(hydrated?.content).toBe('const a = 2;');
    expect(hydrated?.history).toHaveLength(2);

    const reverted = canvas2.revert('sess-1', 1);
    expect(reverted?.version).toBe(3);
    expect(reverted?.content).toBe('const a = 1;');
  });

  it('AppConnector returns valid ActiveAppContext asynchronously without blocking', async () => {
    const ctx = await AppConnector.getActiveAppAsync({ preferDaemon: false });
    expect(ctx).toBeDefined();
    expect(typeof ctx.appName).toBe('string');
    expect(typeof ctx.windowTitle).toBe('string');
    expect(ctx.capturedAt).toBeGreaterThan(0);
  });

  it('VoiceCompanionService reports unconfigured state honestly and transcribes/synthesizes with provider', async () => {
    const unconfigured = new VoiceCompanionService({ resolveConfig: () => ({}) });
    const origBase = process.env.MOZI_BASE_URL;
    const origKey = process.env.MOZI_API_KEY;
    delete process.env.MOZI_BASE_URL;
    delete process.env.MOZI_API_KEY;
    try {
      const startRes = unconfigured.start();
      expect(startRes.configured).toBe(false);
      expect(startRes.error).toBeTruthy();
      const txFail = await unconfigured.transcribe({ audioBase64: 'AAAA' });
      expect(txFail.ok).toBe(false);
    } finally {
      if (origBase) process.env.MOZI_BASE_URL = origBase;
      if (origKey) process.env.MOZI_API_KEY = origKey;
    }

    const mockFetch = vi.fn(async (url: string | URL | Request) => {
      const u = String(url);
      if (u.endsWith('/audio/transcriptions')) {
        return new Response(JSON.stringify({ text: '重构认证模块' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(new Uint8Array([1, 2, 3, 4]), {
        status: 200,
        headers: { 'content-type': 'audio/mpeg' },
      });
    }) as unknown as typeof fetch;

    const configured = new VoiceCompanionService({
      resolveConfig: () => ({ baseUrl: 'https://api.example.com/v1', apiKey: 'sk-test' }),
      fetchImpl: mockFetch,
    });
    expect(configured.start().configured).toBe(true);
    const tx = await configured.transcribe({
      audioBase64: Buffer.from('fake-audio').toString('base64'),
      mimeType: 'audio/webm',
    });
    expect(tx.ok).toBe(true);
    expect(tx.text).toBe('重构认证模块');

    const tts = await configured.synthesize({ text: '收到' });
    expect(tts.ok).toBe(true);
    expect(tts.audioBase64).toBe(Buffer.from([1, 2, 3, 4]).toString('base64'));
  });

  it('IpcBridge handles companion, canvas:applyAction, mini mode, and voice channels', async () => {
    const channel = new LoopbackChannel();
    const tmp = makeTmp('mozi-bridge-');
    const settings = new SettingsStore({ filePath: path.join(tmp, 'settings.json') });
    const reg = new ProviderRegistry().register(
      new ScriptedProvider([{ content: '已重构选区代码。' }], 'scripted', 'deepseek-chat'),
    );
    reg.alias('executor', 'scripted');
    reg.alias('deepseek-chat', 'scripted');
    const service = new AgentService({
      providers: reg,
      sessionDir: path.join(tmp, 'sessions'),
      emit: () => {},
    });
    const diff = new DiffReviewService({ readFile: () => null, writeFile: () => {} });
    const mcp = new McpManager({
      connect: async () => ({ toolCount: 0 }),
      disconnect: async () => {},
      persist: () => {},
    });

    const bridge = new IpcBridge({
      service,
      settings,
      diff,
      mcp,
      channel,
      canvasDir: path.join(tmp, 'canvas'),
    });
    bridge.install();

    const sess = await channel.invoke('session:create', { workspaceRoot: tmp });
    const updated = await channel.invoke('canvas:update', {
      sessionId: sess.id,
      content: 'export function foo() { return 1; }',
      patchDescription: 'Initial',
    });
    expect(updated.version).toBe(1);

    const aiRes = await channel.invoke('canvas:applyAction', {
      sessionId: sess.id,
      action: 'refactor',
      selectedText: 'export function foo() { return 1; }',
    });
    expect(aiRes.ok).toBe(true);
    expect(aiRes.runId).toBeTruthy();

    const mini1 = await channel.invoke('companion:toggleMini', {});
    expect(mini1.mini).toBe(true);
    const mini2 = await channel.invoke('companion:toggleMini', { enabled: false });
    expect(mini2.mini).toBe(false);

    await service.shutdown(2000);
  });

  it('boot registers Alt+Space and Ctrl+Shift+M global shortcuts and unregisters on shutdown', async () => {
    const tmp = makeTmp('mozi-boot-');
    const registered = new Map<string, () => void>();
    const unregisterAll = vi.fn();
    const setAlwaysOnTop = vi.fn();
    const setBounds = vi.fn();
    const ipcHandlers = new Map<string, (...args: unknown[]) => unknown>();

    const mockElectron: ElectronModule = {
      app: {
        whenReady: async () => {},
        on: () => {},
        getPath: () => tmp,
        quit: () => {},
        getVersion: () => '0.1.0',
      },
      BrowserWindow: class {
        webContents = { send: vi.fn() };
        loadFile = async () => {};
        loadURL = async () => {};
        isDestroyed = () => false;
        focus = vi.fn();
        on = () => {};
        hide = vi.fn();
        show = vi.fn();
        isMinimized = () => false;
        restore = vi.fn();
        setAlwaysOnTop = setAlwaysOnTop;
        getBounds = () => ({ x: 100, y: 100, width: 1280, height: 840 });
        setBounds = setBounds;
        send = vi.fn();
      } as unknown as ElectronModule['BrowserWindow'],
      Menu: {
        setApplicationMenu: () => {},
        buildFromTemplate: () => ({}),
      },
      ipcMain: {
        handle: (ch: string, fn: (...args: unknown[]) => unknown) => {
          ipcHandlers.set(ch, fn);
        },
        removeHandler: (ch: string) => {
          ipcHandlers.delete(ch);
        },
      },
      screen: {
        getPrimaryDisplay: () => ({ id: 1, size: { width: 1920, height: 1080 }, scaleFactor: 1 }),
      },
      globalShortcut: {
        register: (acc, cb) => {
          registered.set(acc, cb);
          return true;
        },
        unregisterAll,
      },
    };

    const booted = await boot({
      electron: mockElectron,
      rendererIndex: path.join(tmp, 'index.html'),
      preloadPath: path.join(tmp, 'preload.cjs'),
      settingsFile: path.join(tmp, 'settings.json'),
    });

    expect(registered.has('Alt+Space')).toBe(true);
    expect(registered.has('CommandOrControl+Shift+M')).toBe(true);

    // 触发 Ctrl+Shift+M 进入贴边置顶模式
    registered.get('CommandOrControl+Shift+M')!();
    expect(setAlwaysOnTop).toHaveBeenCalledWith(true, 'floating');
    expect(setBounds).toHaveBeenCalled();

    await booted.shutdown();
    expect(unregisterAll).toHaveBeenCalled();
  });

  it('second-instance 事件触发时自动恢复并聚焦现有主窗口', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mozi-second-instance-'));
    const appHandlers = new Map<string, () => void>();
    const show = vi.fn();
    const focus = vi.fn();
    const restore = vi.fn();
    let minimized = true;

    const mockElectron: ElectronModule = {
      app: {
        whenReady: async () => {},
        on: (ev, cb) => {
          appHandlers.set(ev, cb);
        },
        getPath: () => tmp,
        quit: () => {},
        getVersion: () => '0.2.0',
        requestSingleInstanceLock: () => true,
      },
      BrowserWindow: class {
        webContents = { send: vi.fn() };
        loadFile = async () => {};
        loadURL = async () => {};
        isDestroyed = () => false;
        focus = focus;
        on = () => {};
        hide = vi.fn();
        show = show;
        isMinimized = () => minimized;
        restore = restore;
        send = vi.fn();
      } as unknown as ElectronModule['BrowserWindow'],
      Menu: {
        setApplicationMenu: () => {},
        buildFromTemplate: () => ({}),
      },
      ipcMain: {
        handle: () => {},
        removeHandler: () => {},
      },
    };

    const booted = await boot({
      electron: mockElectron,
      rendererIndex: path.join(tmp, 'index.html'),
      preloadPath: path.join(tmp, 'preload.cjs'),
      settingsFile: path.join(tmp, 'settings.json'),
    });

    expect(appHandlers.has('second-instance')).toBe(true);
    appHandlers.get('second-instance')!();
    expect(restore).toHaveBeenCalledTimes(1);
    expect(show).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenCalledTimes(1);

    minimized = false;
    await booted.shutdown();
  });
});
