import type { IdeContextSnapshot, IdeDiagnostic } from '@mozi/protocol';
import { MoziCodeLensProvider } from './codelens-provider.js';
import { type DaemonBridgeOptions, VscodeDaemonBridge } from './daemon-bridge.js';
import { MoziSidebarProvider } from './sidebar-provider.js';
import type {
  DiagnosticLike,
  ExtensionContextLike,
  TextEditorLike,
  VscodeApiLike,
} from './vscode-types.js';

let activeBridge: VscodeDaemonBridge | null = null;

function mapSeverity(sev: number): IdeDiagnostic['severity'] {
  if (sev === 0) return 'error';
  if (sev === 1) return 'warning';
  return 'info';
}

export function captureIdeContext(vscodeApi: VscodeApiLike): IdeContextSnapshot {
  const workspaceRoot = vscodeApi.workspace.workspaceFolders?.[0]?.uri.fsPath ?? process.cwd();
  const editor: TextEditorLike | undefined = vscodeApi.window.activeTextEditor;
  const appNameRaw = vscodeApi.env?.appName ?? 'VS Code';
  const ideName: IdeContextSnapshot['ideName'] = appNameRaw.toLowerCase().includes('cursor')
    ? 'Cursor'
    : 'VS Code';

  const diagnostics: IdeDiagnostic[] = [];
  if (editor) {
    const raw = vscodeApi.languages.getDiagnostics(editor.document.uri);
    if (Array.isArray(raw)) {
      for (const item of raw as DiagnosticLike[]) {
        if (item && typeof item.message === 'string' && item.range) {
          diagnostics.push({
            file: editor.document.uri.fsPath,
            line: item.range.start.line + 1,
            column: item.range.start.character,
            severity: mapSeverity(item.severity),
            message: item.message,
            ...(item.source ? { source: item.source } : {}),
          });
        }
      }
    }
  }

  const selectedText = editor ? editor.document.getText(editor.selection) : undefined;
  return {
    ideName,
    workspaceRoot,
    ...(editor ? { activeFilePath: editor.document.uri.fsPath } : {}),
    ...(selectedText ? { selectedText } : {}),
    ...(editor
      ? {
          selectionRange: {
            startLine: editor.selection.start.line + 1,
            startCharacter: editor.selection.start.character,
            endLine: editor.selection.end.line + 1,
            endCharacter: editor.selection.end.character,
          },
        }
      : {}),
    ...(diagnostics.length ? { diagnostics } : {}),
    updatedAt: Date.now(),
  };
}

export interface ActivatedExtension {
  bridge: VscodeDaemonBridge;
  sidebar: MoziSidebarProvider;
  codelens: MoziCodeLensProvider;
  syncContextNow: () => Promise<boolean>;
}

/**
 * VS Code 扩展入口；测试环境可直接注入 mock `vscodeApi` 与 `bridgeOpts`。
 */
export function activate(
  context: ExtensionContextLike,
  vscodeApi?: VscodeApiLike,
  bridgeOpts?: DaemonBridgeOptions,
): ActivatedExtension {
  const api: VscodeApiLike = vscodeApi ?? (globalThis as unknown as { vscode: VscodeApiLike }).vscode;
  if (!api) {
    throw new Error('VS Code API is unavailable');
  }

  const bridge = new VscodeDaemonBridge(bridgeOpts);
  activeBridge = bridge;
  const getWs = (): string | undefined => api.workspace.workspaceFolders?.[0]?.uri.fsPath;
  const sidebar = new MoziSidebarProvider(bridge, getWs);
  const codelens = new MoziCodeLensProvider(api);

  const statusBar = api.window.createStatusBarItem?.(2, 100);
  if (statusBar) {
    statusBar.text = '$(sparkle) Mozi: Connecting';
    statusBar.command = 'mozi.startDaemon';
    statusBar.show();
    context.subscriptions.push(statusBar);
    bridge.onConnectionChange((ok) => {
      statusBar.text = ok ? '$(sparkle) Mozi: Connected' : '$(warning) Mozi: Offline';
    });
  }

  const syncContextNow = async (): Promise<boolean> => {
    const snap = captureIdeContext(api);
    sidebar.updateContextBadge(snap);
    return bridge.syncIdeContext(snap);
  };

  let syncTimer: ReturnType<typeof setTimeout> | null = null;
  const scheduleSync = (): void => {
    if (syncTimer) clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
      void syncContextNow();
    }, 200);
  };

  const dispatchAction = async (
    instruction: string,
    arg?: { file?: string; line?: number; symbol?: string; message?: string },
  ): Promise<void> => {
    const snap = captureIdeContext(api);
    await bridge.syncIdeContext(snap);
    const targetFile = arg?.file ?? snap.activeFilePath ?? '(unknown file)';
    const snippet = snap.selectedText
      ? `\n\n选区代码（${targetFile}:${snap.selectionRange?.startLine ?? 1}-${snap.selectionRange?.endLine ?? 1}）：\n\`\`\`\n${snap.selectedText}\n\`\`\``
      : arg?.symbol
        ? `\n\n目标符号：${arg.symbol}（${targetFile}:L${arg.line ?? 1}）`
        : `\n\n当前文件：${targetFile}`;
    const diagInfo = arg?.message
      ? `\n诊断信息：${arg.message}`
      : snap.diagnostics?.length
        ? `\n当前诊断：\n${snap.diagnostics.slice(0, 5).map((d) => `- L${d.line} [${d.severity}] ${d.message}`).join('\n')}`
        : '';
    const prompt = `${instruction}${snippet}${diagInfo}`;
    sidebar.reveal();
    sidebar.postUserPrompt(prompt);
    try {
      await bridge.sendPrompt(prompt, snap.workspaceRoot);
    } catch (err) {
      api.window.showErrorMessage(err instanceof Error ? err.message : String(err));
    }
  };

  context.subscriptions.push(
    api.window.registerWebviewViewProvider('mozi.chatView', sidebar),
    api.languages.registerCodeLensProvider({ scheme: 'file' }, codelens),
    api.window.onDidChangeActiveTextEditor(() => scheduleSync()),
    api.window.onDidChangeTextEditorSelection(() => scheduleSync()),
    api.commands.registerCommand('mozi.openChat', () => sidebar.reveal()),
    api.commands.registerCommand('mozi.explainSelection', (arg) =>
      dispatchAction('请清晰解释这段代码的职责、边界条件与调用链。', arg),
    ),
    api.commands.registerCommand('mozi.refactorSelection', (arg) =>
      dispatchAction('请重构这段代码，提升可读性、健壮性与类型安全性，保持外部行为不变。', arg),
    ),
    api.commands.registerCommand('mozi.generateTests', (arg) =>
      dispatchAction('请为这段代码编写覆盖核心路径与边界条件的单元测试。', arg),
    ),
    api.commands.registerCommand('mozi.fixDiagnostic', (arg) =>
      dispatchAction('请分析并修复以下编译/类型诊断错误，确保改动最小且通过校验。', arg),
    ),
    api.commands.registerCommand('mozi.startDaemon', async () => {
      const ok = await bridge.connect();
      if (ok) {
        api.window.showInformationMessage('Mozi Daemon 已连接。');
        await syncContextNow();
      } else {
        bridge.startDaemonInBackground(getWs());
        api.window.showInformationMessage('正在后台启动 Mozi Daemon，请稍候自动重连...');
      }
    }),
    {
      dispose: () => {
        if (syncTimer) clearTimeout(syncTimer);
        bridge.dispose();
      },
    },
  );

  if (api.languages.onDidChangeDiagnostics) {
    context.subscriptions.push(api.languages.onDidChangeDiagnostics(() => scheduleSync()));
  }

  void bridge.connect().then((ok) => {
    if (ok) void syncContextNow();
  });

  return { bridge, sidebar, codelens, syncContextNow };
}

export function deactivate(): void {
  activeBridge?.dispose();
  activeBridge = null;
}

export { MoziCodeLensProvider } from './codelens-provider.js';
export { VscodeDaemonBridge } from './daemon-bridge.js';
export { MoziSidebarProvider } from './sidebar-provider.js';
export * from './vscode-types.js';
