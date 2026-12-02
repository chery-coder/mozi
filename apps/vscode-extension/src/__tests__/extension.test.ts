import { describe, expect, it, vi } from 'vitest';
import { activate, captureIdeContext, MoziCodeLensProvider } from '../extension.js';
import type { ExtensionContextLike, TextDocumentLike, VscodeApiLike, WebviewViewLike } from '../vscode-types.js';

function createMockDocument(fsPath: string, text: string): TextDocumentLike {
  const lines = text.split('\n');
  return {
    uri: { fsPath, toString: () => `file://${fsPath}` },
    languageId: 'typescript',
    getText: () => text,
    lineCount: lines.length,
    lineAt: (n: number) => ({
      text: lines[n] ?? '',
      range: { start: { line: n, character: 0 }, end: { line: n, character: (lines[n] ?? '').length } },
    }),
  };
}

describe('Phase 2: VS Code Companion Extension', () => {
  it('captures active editor selection & diagnostics and generates CodeLens actions', () => {
    const doc = createMockDocument(
      '/workspace/src/calc.ts',
      ['export function add(a: number, b: number) {', '  return a + b;', '}'].join('\n'),
    );
    const mockApi: VscodeApiLike = {
      env: { appName: 'Visual Studio Code' },
      workspace: { workspaceFolders: [{ uri: { fsPath: '/workspace' } }] },
      window: {
        activeTextEditor: {
          document: doc,
          selection: { start: { line: 0, character: 0 }, end: { line: 2, character: 1 } },
        },
        showInformationMessage: vi.fn(),
        showWarningMessage: vi.fn(),
        showErrorMessage: vi.fn(),
        onDidChangeActiveTextEditor: () => ({ dispose: () => {} }),
        onDidChangeTextEditorSelection: () => ({ dispose: () => {} }),
        registerWebviewViewProvider: () => ({ dispose: () => {} }),
      },
      languages: {
        getDiagnostics: () => [
          {
            range: { start: { line: 1, character: 2 }, end: { line: 1, character: 10 } },
            message: 'Operator + cannot be applied',
            severity: 0,
            source: 'ts',
          },
        ],
        registerCodeLensProvider: () => ({ dispose: () => {} }),
      },
      commands: {
        registerCommand: () => ({ dispose: () => {} }),
      },
    };

    const snap = captureIdeContext(mockApi);
    expect(snap.ideName).toBe('VS Code');
    expect(snap.activeFilePath).toBe('/workspace/src/calc.ts');
    expect(snap.diagnostics).toHaveLength(1);
    expect(snap.diagnostics?.[0]?.severity).toBe('error');

    const lensProvider = new MoziCodeLensProvider(mockApi);
    const lenses = lensProvider.provideCodeLenses(doc);
    expect(lenses.some((l) => l.command?.command === 'mozi.explainSelection')).toBe(true);
    expect(lenses.some((l) => l.command?.command === 'mozi.generateTests')).toBe(true);
    expect(lenses.some((l) => l.command?.command === 'mozi.fixDiagnostic')).toBe(true);
  });

  it('registers all 6 commands and renders secure sidebar Webview HTML with CSP nonce', () => {
    const commands = new Map<string, (...args: any[]) => unknown>();
    let registeredProvider: { resolveWebviewView(v: WebviewViewLike): void } | null = null;
    const mockApi: VscodeApiLike = {
      workspace: { workspaceFolders: [{ uri: { fsPath: '/workspace' } }] },
      window: {
        showInformationMessage: vi.fn(),
        showWarningMessage: vi.fn(),
        showErrorMessage: vi.fn(),
        createStatusBarItem: () => ({ text: '', show: vi.fn(), hide: vi.fn(), dispose: vi.fn() }),
        onDidChangeActiveTextEditor: () => ({ dispose: () => {} }),
        onDidChangeTextEditorSelection: () => ({ dispose: () => {} }),
        registerWebviewViewProvider: (_id, p) => {
          registeredProvider = p;
          return { dispose: () => {} };
        },
      },
      languages: {
        getDiagnostics: () => [],
        registerCodeLensProvider: () => ({ dispose: () => {} }),
      },
      commands: {
        registerCommand: (cmd, cb) => {
          commands.set(cmd, cb);
          return { dispose: () => {} };
        },
      },
    };

    const ctx: ExtensionContextLike = { subscriptions: [] };
    const ext = activate(ctx, mockApi, { stateFile: '/nonexistent/mozi-daemon.json', port: 1 });
    expect([...commands.keys()]).toEqual(
      expect.arrayContaining([
        'mozi.openChat',
        'mozi.explainSelection',
        'mozi.refactorSelection',
        'mozi.generateTests',
        'mozi.fixDiagnostic',
        'mozi.startDaemon',
      ]),
    );

    const view: WebviewViewLike = {
      webview: {
        options: {},
        html: '',
        postMessage: vi.fn(),
        onDidReceiveMessage: () => ({ dispose: () => {} }),
      },
    };
    registeredProvider!.resolveWebviewView(view);
    expect(view.webview.html).toContain('Content-Security-Policy');
    expect(view.webview.html).toContain('acquireVsCodeApi');

    ext.bridge.dispose();
  });
});
