/**
 * VS Code Extension Host 最小类型契约（零外部 @types/vscode 强依赖，兼容真实 VS Code API 与离线单测）。
 */
export interface DisposableLike {
  dispose(): void;
}

export interface PositionLike {
  line: number;
  character: number;
}

export interface RangeLike {
  start: PositionLike;
  end: PositionLike;
}

export interface SelectionLike extends RangeLike {
  isEmpty?: boolean;
}

export interface TextDocumentLike {
  uri: { fsPath: string; toString(): string };
  languageId: string;
  getText(range?: RangeLike): string;
  lineCount: number;
  lineAt(line: number): { text: string; range: RangeLike };
}

export interface TextEditorLike {
  document: TextDocumentLike;
  selection: SelectionLike;
}

export interface DiagnosticLike {
  range: RangeLike;
  message: string;
  severity: number; // 0=Error, 1=Warning, 2=Info, 3=Hint
  source?: string;
}

export interface CodeLensLike {
  range: RangeLike;
  command?: {
    title: string;
    command: string;
    arguments?: unknown[];
  };
}

export interface WebviewLike {
  options: Record<string, unknown>;
  html: string;
  postMessage(message: unknown): Promise<boolean> | void;
  onDidReceiveMessage(listener: (msg: any) => void): DisposableLike;
}

export interface WebviewViewLike {
  webview: WebviewLike;
  show?(preserveFocus?: boolean): void;
}

export interface StatusBarItemLike extends DisposableLike {
  text: string;
  tooltip?: string;
  command?: string;
  show(): void;
  hide(): void;
}

export interface ExtensionContextLike {
  subscriptions: DisposableLike[];
}

export interface VscodeApiLike {
  env?: { appName?: string };
  workspace: {
    workspaceFolders?: Array<{ uri: { fsPath: string } }>;
    getConfiguration?(section: string): { get<T>(key: string, defaultValue?: T): T | undefined };
  };
  window: {
    activeTextEditor?: TextEditorLike;
    showInformationMessage(message: string): void;
    showWarningMessage(message: string): void;
    showErrorMessage(message: string): void;
    createStatusBarItem?(alignment?: number, priority?: number): StatusBarItemLike;
    onDidChangeActiveTextEditor(listener: (e: TextEditorLike | undefined) => void): DisposableLike;
    onDidChangeTextEditorSelection(listener: (e: { textEditor: TextEditorLike }) => void): DisposableLike;
    registerWebviewViewProvider(
      viewId: string,
      provider: { resolveWebviewView(view: WebviewViewLike): void },
    ): DisposableLike;
  };
  languages: {
    getDiagnostics(uri?: { fsPath: string }): DiagnosticLike[] | Array<[{ fsPath: string }, DiagnosticLike[]]>;
    onDidChangeDiagnostics?(listener: () => void): DisposableLike;
    registerCodeLensProvider(
      selector: unknown,
      provider: { provideCodeLenses(document: TextDocumentLike): CodeLensLike[] },
    ): DisposableLike;
  };
  commands: {
    registerCommand(command: string, callback: (...args: any[]) => unknown): DisposableLike;
    executeCommand?(command: string, ...args: unknown[]): Promise<unknown> | void;
  };
}
