/**
 * 会话视图 — 扁平无嵌套信息流，按意图展示次要操作，全量 Reicon 图标。
 */
import * as React from 'react';
import type { RenderItem } from '../../shared/render-item.js';
import type { SessionView as SessionViewState, SubAgentNode } from '../../shared/store.js';
import type { MoziApi } from '../App.js';
import { useApp } from '../i18n.js';
import { AppIcon } from './AppIcon.js';
import { ApprovalCard, type ApprovalCardProps } from './ApprovalCard.js';
import { Lightbox } from './Lightbox.js';

export interface SessionViewProps {
  view: SessionViewState;
  contextBudget?: number;
  estimatedTokens?: number;
  dirtyFiles?: string[];
  api?: MoziApi;
  onResolveApproval: (
    callId: string,
    decision: 'allow' | 'deny',
    opts?: { hunkIds?: string[]; onceForSession?: boolean },
  ) => void;
  onOpenSubSession?: (subSessionId: string) => void;
}

function ToolImage({ api, path }: { api?: MoziApi; path: string }): React.ReactElement | null {
  const { t } = useApp();
  const [src, setSrc] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    setSrc(null);
    setError(null);
    if (!api) {
      setError(t('chat.image.unavailable'));
      return undefined;
    }
    void api
      .invoke('image:read', { path })
      .then((r) => {
        if (cancelled) return;
        const res = r as { ok: boolean; base64?: string; mime?: string; error?: string };
        if (res.ok && res.base64) {
          setSrc(`data:${res.mime ?? 'image/png'};base64,${res.base64}`);
        } else {
          setError(res.error ?? t('chat.image.loadFailed'));
        }
      })
      .catch(() => {
        if (!cancelled) setError(t('chat.image.loadFailed'));
      });
    return () => {
      cancelled = true;
    };
  }, [api, path, t]);

  if (error) {
    return <div className="notice-line">{error}</div>;
  }
  if (!src) {
    return <div className="notice-line">{t('chat.image.loading')}</div>;
  }
  return (
    <>
      <img
        className="tool-image"
        src={src}
        alt={path}
        onClick={() => setOpen(true)}
      />
      {open ? <Lightbox src={src} alt={path} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function formatTime(ts?: string): string {
  if (!ts) return '';
  try {
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return '';
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  } catch {
    return '';
  }
}

function CodeBlock({
  language,
  code,
}: {
  language: string;
  code: string;
  key?: React.Key;
}): React.ReactElement {
  const [copied, setCopied] = React.useState(false);
  const handleCopy = (): void => {
    void navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="code-block intent-host">
      <div className="code-block-head">
        <span className="code-lang">{language || 'code'}</span>
        <div className={`intent-actions${copied ? ' is-visible' : ''}`}>
          <button
            type="button"
            className="btn-ghost"
            onClick={handleCopy}
            aria-label="复制代码"
          >
            <AppIcon name={copied ? 'check' : 'copy'} />
            <span>{copied ? '已复制' : '复制'}</span>
          </button>
        </div>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  );
}

function renderInlineText(text: string): React.ReactNode[] {
  const parts = text.split(/(`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 1) {
      return (
        // biome-ignore lint/suspicious/noArrayIndexKey: 静态分段渲染
        <code key={idx} className="inline-code">
          {part.slice(1, -1)}
        </code>
      );
    }
    return part;
  });
}

function FormattedMessage({
  text,
  streaming,
}: {
  text: string;
  streaming?: boolean;
}): React.ReactElement {
  let processedText = text;
  if (streaming) {
    const matches = text.match(/```/g);
    if (matches && matches.length % 2 !== 0) {
      processedText += '\n```';
    }
  }

  const codeBlockRegex = /```([a-zA-Z0-9_+#-]*)\n([\s\S]*?)```/g;
  const elements: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = codeBlockRegex.exec(processedText)) !== null) {
    const textBefore = processedText.slice(lastIndex, match.index);
    if (textBefore) {
      elements.push(<span key={`text-${lastIndex}`}>{renderInlineText(textBefore)}</span>);
    }
    const language = match[1] ?? '';
    const code = match[2] ?? '';
    elements.push(<CodeBlock key={`code-${match.index}`} language={language} code={code} />);
    lastIndex = match.index + match[0].length;
  }

  const textAfter = processedText.slice(lastIndex);
  if (textAfter) {
    elements.push(<span key={`text-${lastIndex}`}>{renderInlineText(textAfter)}</span>);
  }

  return (
    <>
      {elements}
      {streaming ? <span className="msg-streaming">▌</span> : null}
    </>
  );
}

function AssistantMessage({
  item,
}: {
  item: Extract<RenderItem, { kind: 'assistant' }>;
}): React.ReactElement {
  const [copied, setCopied] = React.useState(false);
  const handleCopy = (): void => {
    void navigator.clipboard.writeText(item.text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };
  const timeStr = formatTime(item.ts);

  return (
    <article className="msg-block intent-host">
      <div className="msg-head">
        <span className="msg-author">Mozi</span>
        <div className="msg-meta">
          {timeStr ? <span>{timeStr}</span> : null}
          <div className={`intent-actions${copied ? ' is-visible' : ''}`}>
            <button
              type="button"
              className="btn-icon"
              onClick={handleCopy}
              aria-label="复制"
            >
              <AppIcon name={copied ? 'check' : 'copy'} />
            </button>
          </div>
        </div>
      </div>
      <div className="msg-assistant-text">
        <FormattedMessage text={item.text} streaming={item.streaming} />
      </div>
    </article>
  );
}

function UserMessage({
  item,
}: {
  item: Extract<RenderItem, { kind: 'user' }>;
}): React.ReactElement {
  const [copied, setCopied] = React.useState(false);
  const handleCopy = (): void => {
    void navigator.clipboard.writeText(item.text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <article className="msg-block user intent-host">
      <div className="msg-user-surface">{item.text}</div>
      <div className={`intent-actions${copied ? ' is-visible' : ''}`}>
        <button
          type="button"
          className="btn-icon"
          onClick={handleCopy}
          aria-label="复制"
        >
          <AppIcon name={copied ? 'check' : 'copy'} />
        </button>
      </div>
    </article>
  );
}

function ReasoningBox({
  item,
}: {
  item: Extract<RenderItem, { kind: 'reasoning' }>;
}): React.ReactElement {
  const [expanded, setExpanded] = React.useState(false);
  const timeStr = formatTime(item.ts);

  return (
    <div className="tool-row-block">
      <div className="tool-row-head" onClick={() => setExpanded(!expanded)}>
        <AppIcon name={expanded ? 'angleDown' : 'angleRight'} />
        <span className="tool-row-name">推理过程</span>
        <span className="tool-row-meta">{timeStr}</span>
      </div>
      {expanded ? <pre className="tool-pre">{item.text}</pre> : null}
    </div>
  );
}

function ToolCard({
  item,
  api,
}: {
  item: Extract<RenderItem, { kind: 'tool' }>;
  api?: MoziApi;
}): React.ReactElement {
  const [expanded, setExpanded] = React.useState(false);
  const hasDetails = item.args != null || Boolean(item.summary);
  const iconName =
    item.state === 'error'
      ? 'alertTriangle'
      : item.state === 'done'
        ? 'check'
        : 'clock';

  return (
    <div className="tool-row-block">
      <div
        className="tool-row-head"
        onClick={() => hasDetails && setExpanded(!expanded)}
      >
        <AppIcon name={iconName} />
        <span className="tool-row-name">{item.name || item.callId}</span>
        {item.summary && !expanded ? (
          <span className="tool-row-summary">{item.summary}</span>
        ) : null}
        <span className="tool-row-meta">
          {item.durationMs != null ? `${item.durationMs}ms` : ''}
          {hasDetails ? <AppIcon name={expanded ? 'angleUp' : 'angleDown'} /> : null}
        </span>
      </div>

      {expanded ? (
        <div className="tool-row-body">
          {item.args != null ? (
            <pre className="tool-pre">{JSON.stringify(item.args, null, 2)}</pre>
          ) : null}
          {item.summary ? <pre className="tool-pre">{item.summary}</pre> : null}
        </div>
      ) : null}

      {item.display?.kind === 'image' ? <ToolImage api={api} path={item.display.path} /> : null}
    </div>
  );
}

function UsageRow({
  item,
}: {
  item: Extract<RenderItem, { kind: 'usage' }>;
}): React.ReactElement {
  return (
    <div className="usage-line">
      <span>{item.usage.totalTokens.toLocaleString()} tokens</span>
      {item.steps != null ? <span>{item.steps} 步</span> : null}
      {item.usage.costUsd ? <span>${item.usage.costUsd.toFixed(4)}</span> : null}
    </div>
  );
}

function RenderRow({
  item,
  api,
}: {
  item: RenderItem;
  api?: MoziApi;
  key?: React.Key;
}): React.ReactElement | null {
  switch (item.kind) {
    case 'user':
      return <UserMessage item={item} />;
    case 'assistant':
      return <AssistantMessage item={item} />;
    case 'reasoning':
      return <ReasoningBox item={item} />;
    case 'tool':
      return <ToolCard item={item} api={api} />;
    case 'compacted':
      return (
        <div className="notice-line">
          <span>上下文已压缩，节省 {item.savedTokens} tokens</span>
          <span>{formatTime(item.ts)}</span>
        </div>
      );
    case 'subagent':
      return (
        <div className="notice-line">
          <span>
            {item.subSessionId.split('/').pop()} · {item.state}
          </span>
          {item.currentTool ? <span>{item.currentTool}</span> : null}
        </div>
      );
    case 'notice':
      return (
        <div className="notice-line">
          <span>{item.text}</span>
          <span>{formatTime(item.ts)}</span>
        </div>
      );
    case 'usage':
      return <UsageRow item={item} />;
    case 'approval':
    case 'todo':
      return null;
    default:
      return null;
  }
}

function PlanPanel({
  tasks,
}: {
  tasks: Extract<RenderItem, { kind: 'todo' }>['tasks'];
}): React.ReactElement {
  return (
    <section className="side-section">
      <h2 className="side-title">计划</h2>
      <ul className="plan-list">
        {tasks.length === 0 ? <li className="kv-label">暂无</li> : null}
        {tasks.map((task) => (
          <li key={task.id} className={`plan-item${task.status === 'done' ? ' done' : ''}`}>
            <span
              className={`plan-dot${
                task.status === 'done'
                  ? ' done'
                  : task.status === 'in_progress'
                    ? ' active'
                    : ''
              }`}
            />
            <span>{task.title}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ContextPanel({
  budget,
  used,
  compacted,
  dirty,
  usage,
  model,
}: {
  budget?: number;
  used?: number;
  compacted: number;
  dirty: string[];
  usage?: { inputTokens: number; outputTokens: number; totalTokens: number };
  model?: string;
}): React.ReactElement {
  const ratio = budget && used ? Math.min(1, used / budget) : 0;
  const pct = Math.round(ratio * 100);

  return (
    <section className="side-section">
      <h2 className="side-title">上下文</h2>
      <div className="budget-bar">
        <div className="budget-fill" style={{ width: `${pct}%` }} />
      </div>
      <div className="kv-list">
        <div className="kv-row">
          <span className="kv-label">已用</span>
          <span className="kv-value">
            {(used ?? 0).toLocaleString()} / {budget?.toLocaleString() ?? '—'}
          </span>
        </div>
        <div className="kv-row">
          <span className="kv-label">压缩</span>
          <span className="kv-value">{compacted}</span>
        </div>
        {usage ? (
          <div className="kv-row">
            <span className="kv-label">本轮</span>
            <span className="kv-value">{usage.totalTokens.toLocaleString()}</span>
          </div>
        ) : null}
        {model ? (
          <div className="kv-row">
            <span className="kv-label">模型</span>
            <span className="kv-value" title={model}>
              {model}
            </span>
          </div>
        ) : null}
        {dirty.length > 0 ? (
          <div className="kv-row">
            <span className="kv-label">外部变更</span>
            <span className="kv-value accent">{dirty.length}</span>
          </div>
        ) : null}
      </div>
    </section>
  );
}

export function SessionView(props: SessionViewProps): React.ReactElement {
  const { view } = props;
  const todos = [...view.items].reverse().find((it) => it.kind === 'todo');
  const compacted = view.items.filter((it) => it.kind === 'compacted').length;
  const messagesRef = React.useRef<HTMLDivElement | null>(null);
  const shouldScrollRef = React.useRef(true);

  const scrollToBottom = React.useCallback((): void => {
    const el = messagesRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, []);

  const onScroll = (): void => {
    const el = messagesRef.current;
    if (!el) return;
    shouldScrollRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 50;
  };

  React.useEffect(() => {
    if (view.items.length > 0 && shouldScrollRef.current) {
      scrollToBottom();
    }
    return undefined;
  }, [view.items, scrollToBottom]);

  React.useEffect(() => {
    scrollToBottom();
    return undefined;
  }, [scrollToBottom]);

  return (
    <div className="chat-view">
      <div className="chat-main">
        <div className="chat-messages" ref={messagesRef} onScroll={onScroll}>
          <div className="chat-stream-inner">
            {view.items.map((item, i) => (
              <RenderRow
                key={item.id === 'update' ? `u-${i}` : `${item.id}-${i}`}
                item={item}
                api={props.api}
              />
            ))}
            {view.pendingApprovals.map((it) =>
              it.kind === 'approval' ? (
                <ApprovalCard
                  key={it.id}
                  {...(it.agentType ? { agentType: it.agentType } : {})}
                  toolName={it.call.name}
                  reason={it.reason as ApprovalCardProps['reason']}
                  onResolve={(decision, opts) =>
                    props.onResolveApproval(it.callId, decision, opts)
                  }
                />
              ) : null,
            )}
            {view.subagents.length > 0 ? (
              <div className="tool-row-block">
                <div className="tool-row-head">
                  <AppIcon name="cpu" />
                  <span className="tool-row-name">子智能体</span>
                  <span className="tool-row-meta">{view.subagents.length}</span>
                </div>
                <div className="kv-list">
                  {view.subagents.map((s: SubAgentNode) => (
                    <button
                      type="button"
                      key={s.subSessionId}
                      className="kv-row"
                      onClick={() => props.onOpenSubSession?.(s.subSessionId)}
                    >
                      <span className="kv-value">{s.subSessionId.split('/').pop()}</span>
                      <span className="kv-label">{s.currentTool ?? s.state}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <aside className="chat-side">
        <PlanPanel tasks={todos && todos.kind === 'todo' ? todos.tasks : []} />
        <ContextPanel
          {...(view.contextBudget != null ? { budget: view.contextBudget } : {})}
          {...(view.contextUsed != null ? { used: view.contextUsed } : {})}
          compacted={compacted}
          dirty={props.dirtyFiles ?? []}
          {...(view.usage ? { usage: view.usage } : {})}
          {...(view.usage?.model ? { model: view.usage.model } : {})}
        />
      </aside>
    </div>
  );
}
