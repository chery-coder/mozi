import * as crypto from 'node:crypto';
import type { DaemonEventEnvelope, IdeContextSnapshot } from '@mozi/protocol';
import type { VscodeDaemonBridge } from './daemon-bridge.js';
import type { WebviewViewLike } from './vscode-types.js';

/**
 * VS Code 侧边栏 Webview 会话视图：
 * 极简中性灰白/深色设计，展示活跃 IDE 上下文标签、流式输出与内联审批动作。
 */
export class MoziSidebarProvider {
  private view: WebviewViewLike | null = null;
  private latestContext: IdeContextSnapshot | null = null;

  constructor(
    private readonly bridge: VscodeDaemonBridge,
    private readonly getWorkspaceRoot: () => string | undefined,
  ) {
    this.bridge.onEvent((env) => this.forwardDaemonEvent(env));
  }

  public updateContextBadge(ctx: IdeContextSnapshot): void {
    this.latestContext = ctx;
    this.view?.webview.postMessage({ type: 'ide:context', context: ctx });
  }

  public postUserPrompt(prompt: string): void {
    this.view?.webview.postMessage({ type: 'chat:user', text: prompt });
  }

  public reveal(): void {
    this.view?.show?.(true);
  }

  public resolveWebviewView(webviewView: WebviewViewLike): void {
    this.view = webviewView;
    webviewView.webview.options = { enableScripts: true };
    webviewView.webview.html = this.renderHtml(crypto.randomBytes(12).toString('hex'));

    webviewView.webview.onDidReceiveMessage(async (msg: Record<string, unknown>) => {
      if (msg.type === 'sendPrompt' && typeof msg.text === 'string' && msg.text.trim()) {
        try {
          await this.bridge.sendPrompt(msg.text.trim(), this.getWorkspaceRoot());
        } catch (err) {
          this.view?.webview.postMessage({
            type: 'chat:error',
            message: err instanceof Error ? err.message : String(err),
          });
        }
      } else if (
        msg.type === 'resolveApproval' &&
        typeof msg.sessionId === 'string' &&
        typeof msg.callId === 'string'
      ) {
        const decision = msg.decision === 'allow' ? 'allow' : 'deny';
        await this.bridge.resolveApproval(msg.sessionId, msg.callId, decision);
      } else if (msg.type === 'abort') {
        await this.bridge.abort();
      }
    });

    if (this.latestContext) {
      this.updateContextBadge(this.latestContext);
    }
  }

  private forwardDaemonEvent(env: DaemonEventEnvelope): void {
    if (!this.view) return;
    this.view.webview.postMessage({ type: 'daemon:event', envelope: env });
  }

  public renderHtml(nonce: string): string {
    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';" />
<style>
  :root { --bg: #ffffff; --fg: #181818; --muted: #6a6a6a; --accent: #181818; --surface: #f5f5f5; }
  @media (prefers-color-scheme: dark) {
    :root { --bg: #111111; --fg: #f3f3f3; --muted: #9a9a9a; --accent: #ffffff; --surface: #1b1b1b; }
  }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 16px; background: var(--bg); color: var(--fg); font-family: 'Geist', -apple-system, sans-serif; font-size: 14px; display: flex; flex-direction: column; height: 100vh; gap: 16px; }
  header { display: flex; align-items: center; justify-content: space-between; }
  h1 { font-size: 18px; font-weight: 600; margin: 0; }
  #ctx { font-size: 12px; color: var(--muted); }
  #messages { flex: 1; overflow-y: auto; display: flex; flex-direction: column; gap: 12px; }
  .msg { padding: 12px; border-radius: 12px; background: var(--surface); white-space: pre-wrap; line-height: 1.5; }
  .msg.user { background: transparent; padding-left: 0; font-weight: 500; }
  .approval { padding: 12px; border-radius: 12px; background: var(--surface); display: flex; flex-direction: column; gap: 8px; }
  .actions { display: flex; gap: 8px; }
  button { padding: 8px 12px; border-radius: 8px; border: none; cursor: pointer; font-size: 13px; font-weight: 500; }
  .primary { background: var(--accent); color: var(--bg); }
  .secondary { background: transparent; color: var(--muted); }
  form { display: flex; gap: 8px; }
  textarea { flex: 1; resize: none; padding: 12px; border-radius: 12px; border: 1px solid rgba(128,128,128,0.2); background: var(--surface); color: var(--fg); font: inherit; }
</style>
</head>
<body>
  <header>
    <h1>Mozi</h1>
    <span id="ctx">未同步编辑器上下文</span>
  </header>
  <div id="messages"></div>
  <form id="form">
    <textarea id="input" rows="2" placeholder="输入编码任务..."></textarea>
    <button type="submit" class="primary">发送</button>
  </form>
<script nonce="${nonce}">
  const vscode = acquireVsCodeApi();
  const list = document.getElementById('messages');
  const ctxEl = document.getElementById('ctx');
  const form = document.getElementById('form');
  const input = document.getElementById('input');
  let activeAssistant = null;

  function append(cls, text) {
    const el = document.createElement('div');
    el.className = 'msg ' + cls;
    el.textContent = text;
    list.appendChild(el);
    list.scrollTop = list.scrollHeight;
    return el;
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    append('user', text);
    activeAssistant = null;
    vscode.postMessage({ type: 'sendPrompt', text });
    input.value = '';
  });

  window.addEventListener('message', (e) => {
    const msg = e.data;
    if (msg.type === 'ide:context' && msg.context) {
      ctxEl.textContent = msg.context.activeFilePath || msg.context.workspaceRoot;
    } else if (msg.type === 'chat:user') {
      append('user', msg.text);
      activeAssistant = null;
    } else if (msg.type === 'chat:error') {
      append('assistant', '错误: ' + msg.message);
    } else if (msg.type === 'daemon:event' && msg.envelope && msg.envelope.event) {
      const ev = msg.envelope.event;
      if (ev.type === 'message.delta') {
        if (!activeAssistant) activeAssistant = append('assistant', '');
        activeAssistant.textContent += ev.text;
      } else if (ev.type === 'message.completed' && ev.message && ev.message.content) {
        if (!activeAssistant) append('assistant', ev.message.content);
        activeAssistant = null;
      } else if (ev.type === 'tool.approval.required') {
        const card = document.createElement('div');
        card.className = 'approval';
        card.innerHTML = '<div>需要审批：' + ev.call.name + '</div>';
        const actions = document.createElement('div');
        actions.className = 'actions';
        const allow = document.createElement('button');
        allow.className = 'primary';
        allow.textContent = '批准';
        allow.onclick = () => vscode.postMessage({ type: 'resolveApproval', sessionId: msg.envelope.sessionId, callId: ev.call.id, decision: 'allow' });
        const deny = document.createElement('button');
        deny.className = 'secondary';
        deny.textContent = '拒绝';
        deny.onclick = () => vscode.postMessage({ type: 'resolveApproval', sessionId: msg.envelope.sessionId, callId: ev.call.id, decision: 'deny' });
        actions.appendChild(allow);
        actions.appendChild(deny);
        card.appendChild(actions);
        list.appendChild(card);
      }
    }
  });
</script>
</body>
</html>`;
  }
}
