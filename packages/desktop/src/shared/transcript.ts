/**
 * 会话对话稿导出（分享功能，§分享按钮）— 纯函数，不依赖 Node / React。
 *
 * 两份产物：
 *   - Markdown：贴进剪贴板，可粘到任何 Markdown 编辑器 / 聊天窗口；
 *   - 独立 HTML：自带内联样式的单文件页面，双击即可在浏览器打开。
 *
 * 与渲染语义共享同一 RenderItem 模型（shared/render-item.ts）：
 *   user / assistant / tool / todo / subagent / notice 导出；
 *   reasoning / approval / compacted / usage 属内部过程，默认不导出。
 */
import type { RenderItem } from './render-item.js';

/** 角色与工具状态的文案（由 UI 层传 i18n 值；缺省用中文）。 */
export interface TranscriptLabels {
  user?: string;
  assistant?: string;
  tool?: string;
  requested?: string;
  running?: string;
  done?: string;
  error?: string;
}

const DEFAULT_LABELS: Required<TranscriptLabels> = {
  user: '用户',
  assistant: '助手',
  tool: '工具',
  requested: '待执行',
  running: '执行中',
  done: '完成',
  error: '出错',
};

function withDefaults(l?: TranscriptLabels): Required<TranscriptLabels> {
  return {
    user: l?.user ?? DEFAULT_LABELS.user,
    assistant: l?.assistant ?? DEFAULT_LABELS.assistant,
    tool: l?.tool ?? DEFAULT_LABELS.tool,
    requested: l?.requested ?? DEFAULT_LABELS.requested,
    running: l?.running ?? DEFAULT_LABELS.running,
    done: l?.done ?? DEFAULT_LABELS.done,
    error: l?.error ?? DEFAULT_LABELS.error,
  };
}

function stateWord(
  state: 'requested' | 'running' | 'done' | 'error',
  L: Required<TranscriptLabels>,
): string {
  if (state === 'done') return L.done;
  if (state === 'error') return L.error;
  if (state === 'running') return L.running;
  return L.requested;
}

function durationSuffix(durationMs: number | undefined): string {
  return durationMs != null && durationMs > 0 ? ` · ${(durationMs / 1000).toFixed(1)}s` : '';
}

/** 工具结果摘要导出上限（防超长 base64 / 大日志撑爆剪贴板与文件）。 */
const SUMMARY_LIMIT = 2000;

/**
 * RenderItem 列表 → Markdown 对话稿。
 */
export function transcriptToMarkdown(
  items: readonly RenderItem[],
  title: string,
  labels?: TranscriptLabels,
): string {
  const L = withDefaults(labels);
  const out: string[] = [`# ${title}`, '', `> Mozi · ${new Date().toLocaleString()}`, ''];
  for (const it of items) {
    switch (it.kind) {
      case 'user':
        out.push(`## 🧑 ${L.user}`, '', it.text.trim() || '…', '');
        break;
      case 'assistant':
        out.push(`## 🤖 ${L.assistant}`, '', it.text.trim() || '…', '');
        break;
      case 'tool': {
        out.push(
          `> 🔧 **${it.name || L.tool}** · ${stateWord(it.state, L)}${durationSuffix(it.durationMs)}`,
        );
        if (it.summary) {
          out.push(
            '> ```',
            ...it.summary
              .slice(0, SUMMARY_LIMIT)
              .split('\n')
              .map((l) => `> ${l}`),
            '> ```',
          );
        }
        out.push('');
        break;
      }
      case 'todo':
        out.push('**📋 Todo**', '');
        for (const tk of it.tasks) {
          out.push(`- [${tk.status === 'completed' ? 'x' : ' '}] ${tk.title}`);
        }
        out.push('');
        break;
      case 'subagent':
        out.push(
          `> 🤖 **${it.agentType || L.tool}** · ${it.state}${it.summary ? ` — ${it.summary}` : ''}`,
          '',
        );
        break;
      case 'notice':
        out.push(
          `> ${it.level === 'error' ? '❌' : it.level === 'warn' ? '⚠️' : 'ℹ️'} ${it.text}`,
          '',
        );
        break;
      default:
        // reasoning / approval / compacted / usage 不导出
        break;
    }
  }
  return `${out
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()}\n`;
}

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * RenderItem 列表 → 独立单文件 HTML（内联样式，无外部依赖）。
 */
export function transcriptToStandaloneHtml(
  items: readonly RenderItem[],
  title: string,
  labels?: TranscriptLabels,
): string {
  const L = withDefaults(labels);
  const body: string[] = [];
  for (const it of items) {
    switch (it.kind) {
      case 'user':
        body.push(
          `<div class="msg user"><div class="role">🧑 ${esc(L.user)}</div><div class="text">${esc(it.text)}</div></div>`,
        );
        break;
      case 'assistant':
        body.push(
          `<div class="msg assistant"><div class="role">🤖 ${esc(L.assistant)}</div><div class="text">${esc(it.text)}</div></div>`,
        );
        break;
      case 'tool':
        body.push(
          `<div class="tool ${it.state}"><span class="tool-name">🔧 ${esc(it.name || L.tool)}</span><span class="tool-state">${esc(stateWord(it.state, L))}${esc(durationSuffix(it.durationMs))}</span>${it.summary ? `<pre>${esc(it.summary.slice(0, SUMMARY_LIMIT))}</pre>` : ''}</div>`,
        );
        break;
      case 'todo':
        body.push(
          `<div class="todo"><div class="role">📋 Todo</div><ul>${it.tasks.map((tk) => `<li>${tk.status === 'completed' ? '✅' : '⬜'} ${esc(tk.title)}</li>`).join('')}</ul></div>`,
        );
        break;
      case 'subagent':
        body.push(
          `<div class="tool"><span class="tool-name">🤖 ${esc(it.agentType || L.tool)}</span><span class="tool-state">${esc(it.state)}</span>${it.summary ? `<div class="text">${esc(it.summary)}</div>` : ''}</div>`,
        );
        break;
      case 'notice':
        body.push(`<div class="notice ${it.level}">${esc(it.text)}</div>`);
        break;
      default:
        break;
    }
  }
  const stamp = esc(new Date().toLocaleString());
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #f6f7f9; color: #1f2328;
         font: 14px/1.65 -apple-system, "Segoe UI", "Microsoft YaHei", sans-serif; }
  .wrap { max-width: 860px; margin: 0 auto; padding: 32px 20px 64px; }
  header h1 { font-size: 20px; margin: 0 0 4px; }
  header .meta { color: #6b7280; font-size: 12px; margin-bottom: 24px; }
  .msg { background: #fff; border: 1px solid #e5e7eb; border-radius: 10px;
         padding: 12px 16px; margin: 12px 0; }
  .msg.user { border-left: 3px solid #3b82f6; }
  .msg.assistant { border-left: 3px solid #10b981; }
  .role { font-size: 12px; font-weight: 600; color: #6b7280; margin-bottom: 6px; }
  .text { white-space: pre-wrap; word-break: break-word; }
  .tool, .subagent { background: #fff; border: 1px dashed #d1d5db; border-radius: 8px;
                     padding: 8px 12px; margin: 8px 0; font-size: 12px; }
  .tool pre { background: #f3f4f6; border-radius: 6px; padding: 8px; overflow: auto;
              max-height: 300px; font-size: 12px; margin: 6px 0 0;
              font-family: Consolas, Menlo, monospace; }
  .tool-name { font-weight: 600; margin-right: 8px; }
  .tool-state { color: #6b7280; }
  .tool.error .tool-state { color: #dc2626; }
  .todo { background: #fff; border: 1px solid #e5e7eb; border-radius: 10px;
          padding: 10px 16px; margin: 12px 0; }
  .todo ul { margin: 6px 0 0; padding-left: 18px; }
  .notice { border-radius: 8px; padding: 8px 12px; margin: 8px 0; font-size: 13px;
            background: #eef2ff; }
  .notice.warn { background: #fef3c7; }
  .notice.error { background: #fee2e2; }
</style>
</head>
<body>
<div class="wrap">
<header><h1>${esc(title)}</h1><div class="meta">Mozi · ${stamp}</div></header>
${body.join('\n')}
</div>
</body>
</html>
`;
}
