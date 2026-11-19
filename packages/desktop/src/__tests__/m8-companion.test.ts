import { describe, it, expect } from 'vitest';
import { AppConnector } from '../main/app-connector.js';
import { CanvasService } from '../main/canvas-service.js';
import { LoopbackChannel } from '@mozi/protocol';
import { IpcBridge } from '../main/ipc-bridge.js';

describe('M8 Desktop Companion & Canvas Tests', () => {
  it('AppConnector returns valid ActiveAppContext', () => {
    const ctx = AppConnector.getActiveApp();
    expect(ctx).toBeDefined();
    expect(ctx.capturedAt).toBeGreaterThan(0);
    expect(typeof ctx.windowTitle).toBe('string');
  });

  it('CanvasService handles document versions and updates', () => {
    const service = new CanvasService();
    const doc = service.update('session-1', 'const a = 1;', 'initial');
    expect(doc.version).toBe(1);
    expect(doc.content).toBe('const a = 1;');

    const updated = service.update('session-1', 'const a = 2;', 'update variable');
    expect(updated.version).toBe(2);
    expect(updated.content).toBe('const a = 2;');
    expect(updated.history.length).toBe(2);

    const fetched = service.get('session-1');
    expect(fetched?.content).toBe('const a = 2;');
  });

  it('IpcBridge handles companion and canvas IPC channels', async () => {
    const ch = new LoopbackChannel();
    const bridge = new IpcBridge({
      service: {
        attachWindow: () => ({ alreadyOpen: false, focus: null }),
        detachWindow: () => {},
      } as any,
      channel: ch,
    });
    bridge.install();

    const appCtx = await ch.invoke('companion:getActiveApp', undefined as any);
    expect(appCtx).toBeDefined();
    expect(appCtx.appName).toBeDefined();

    const canvasDoc = await ch.invoke('canvas:update', {
      sessionId: 'sess-test',
      content: 'export function hello() {}',
      patchDescription: 'add hello',
    });
    expect(canvasDoc.content).toBe('export function hello() {}');

    const getDoc = await ch.invoke('canvas:get', { sessionId: 'sess-test' });
    expect(getDoc?.version).toBe(1);

    const voiceStart = await ch.invoke('voice:start', undefined as any);
    expect(voiceStart.ok).toBe(true);
  });
});
