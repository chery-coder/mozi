/**
 * 分享菜单 — 面包屑栏「分享」按钮的下拉（点击弹出，Esc / 点外部关闭）。
 *
 * 两个动作：
 *   - 复制为 Markdown：对话稿写剪贴板（navigator.clipboard，execCommand 兜底）；
 *   - 导出为 HTML：独立单文件页面经 `session:export` 通道保存（主进程原生保存框）。
 *
 * 操作反馈直接替换按钮文案 2 秒（已复制 ✓ / 已导出 ✓ / 操作失败）。
 */
import * as React from 'react';
import type { RenderItem } from '../../shared/render-item.js';
import { transcriptToMarkdown, transcriptToStandaloneHtml } from '../../shared/transcript.js';
import type { MoziApi } from '../App.js';
import { useApp } from '../i18n.js';

export interface ShareMenuProps {
  api: MoziApi;
  items: RenderItem[];
  title: string;
}

type Feedback = 'none' | 'copied' | 'exported' | 'failed';

/** 剪贴板写入：优先 async Clipboard API，失败退化 execCommand。 */
async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
}

/** 文件名安全化 + 时间戳：mozi-<标题>-20260915-1353.html */
function defaultFilename(title: string): string {
  const safe =
    title
      .replace(/[\\/:*?"<>|\s]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'session';
  const d = new Date();
  const p = (n: number): string => String(n).padStart(2, '0');
  return `mozi-${safe}-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.html`;
}

export function ShareMenu(props: ShareMenuProps): React.ReactElement {
  const { t } = useApp();
  const [open, setOpen] = React.useState(false);
  const [feedback, setFeedback] = React.useState<Feedback>('none');
  const rootRef = React.useRef<HTMLDivElement | null>(null);
  const timerRef = React.useRef<number | null>(null);

  const flash = (f: Feedback): void => {
    setFeedback(f);
    if (timerRef.current != null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setFeedback('none'), 2000);
  };

  // 点击面板外部或按 Esc 关闭（与 PermissionMenu 一致）。
  React.useEffect(() => {
    if (!open) return;
    const onDocDown = (e: Event): void => {
      const target = e.target as Node | null;
      if (target && rootRef.current && !rootRef.current.contains(target)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // 卸载时清理反馈定时器。
  React.useEffect(
    () => () => {
      if (timerRef.current != null) window.clearTimeout(timerRef.current);
    },
    [],
  );

  const labels = (): Parameters<typeof transcriptToMarkdown>[2] => ({
    user: t('share.role.user'),
    assistant: t('share.role.assistant'),
    tool: t('share.role.tool'),
    requested: t('share.state.requested'),
    running: t('share.state.running'),
    done: t('share.state.done'),
    error: t('share.state.error'),
  });

  const copyMarkdown = async (): Promise<void> => {
    setOpen(false);
    try {
      await copyText(transcriptToMarkdown(props.items, props.title, labels()));
      flash('copied');
    } catch {
      flash('failed');
    }
  };

  const exportHtml = async (): Promise<void> => {
    setOpen(false);
    try {
      const html = transcriptToStandaloneHtml(props.items, props.title, labels());
      const res = (await props.api.invoke('session:export', {
        title: props.title,
        defaultFilename: defaultFilename(props.title),
        html,
      })) as { ok?: boolean; canceled?: boolean; error?: string };
      if (res?.canceled) return;
      flash(res?.ok ? 'exported' : 'failed');
    } catch {
      flash('failed');
    }
  };

  const btnLabel =
    feedback === 'copied'
      ? t('share.copied')
      : feedback === 'exported'
        ? t('share.exported')
        : feedback === 'failed'
          ? t('share.failed')
          : t('session.share');

  return (
    <div className="share-wrap" ref={rootRef}>
      <button
        type="button"
        className="breadcrumb-btn"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
      >
        {btnLabel}
      </button>
      {open ? (
        <div className="share-menu" role="menu">
          <button
            type="button"
            className="share-menu-item"
            role="menuitem"
            onClick={() => {
              void copyMarkdown();
            }}
          >
            📋 {t('share.copyMd')}
          </button>
          <button
            type="button"
            className="share-menu-item"
            role="menuitem"
            onClick={() => {
              void exportHtml();
            }}
          >
            🌐 {t('share.exportHtml')}
          </button>
        </div>
      ) : null}
    </div>
  );
}
