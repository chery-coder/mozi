import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DaemonClient, type DaemonEventEnvelope } from '@mozi/protocol';
import { ProviderRegistry, ScriptedProvider } from '@mozi/providers';
import { MoziDaemonServer } from '../daemon.js';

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

describe('Phase 2: MoziDaemonServer & Multi-Client DaemonClient', () => {
  it('starts daemon, syncs IDE context, streams SSE events and completes runs', async () => {
    const ws = makeTmp('mozi-daemon-ws-');
    const sessDir = makeTmp('mozi-daemon-sess-');
    const stateFile = path.join(makeTmp('mozi-daemon-state-'), 'daemon.json');

    const reg = new ProviderRegistry().register(
      new ScriptedProvider([{ content: '守护进程响应成功！' }], 'scripted', 'deepseek-chat'),
    );
    reg.alias('executor', 'scripted');
    reg.alias('deepseek-chat', 'scripted');

    const daemon = new MoziDaemonServer({
      port: 0,
      workspaceRoot: ws,
      sessionDir: sessDir,
      stateFile,
      providers: reg,
      policyMode: 'full-auto',
    });

    const info = await daemon.start();
    expect(info.port).toBeGreaterThan(0);
    expect(fs.existsSync(stateFile)).toBe(true);

    const client = new DaemonClient({ stateFile });
    const ping = await client.ping();
    expect(ping.ok).toBe(true);

    await client.updateIdeContext({
      ideName: 'VS Code',
      workspaceRoot: ws,
      activeFilePath: path.join(ws, 'src', 'auth.ts'),
      selectedText: 'export function login() {}',
      diagnostics: [{ file: 'src/auth.ts', line: 1, severity: 'error', message: 'Missing return type' }],
      updatedAt: Date.now(),
    });
    const savedCtx = await client.getIdeContext();
    expect(savedCtx?.ideName).toBe('VS Code');
    expect(savedCtx?.selectedText).toContain('login');

    const events: DaemonEventEnvelope[] = [];
    const donePromise = new Promise<void>((resolve) => {
      const unsub = client.subscribeEvents((env) => {
        events.push(env);
        if (env.kind === 'session:status' && env.state === 'completed') {
          unsub();
          resolve();
        }
      });
    });

    const created = await client.createSession({ workspaceRoot: ws });
    const run = await client.startRun({ sessionId: created.id, text: '你好守护进程' });
    expect(run.accepted).toBe(true);

    await donePromise;
    expect(
      events.some((e) => e.kind === 'engine:event' && e.event?.type === 'message.completed'),
    ).toBe(true);

    const status = await client.status();
    expect(status.activeSessions).toBeGreaterThanOrEqual(1);
    expect(status.ideContext?.ideName).toBe('VS Code');

    await daemon.stop();
    expect(fs.existsSync(stateFile)).toBe(false);
  });
});
