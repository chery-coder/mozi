import * as React from 'react';
import type { RenderItem } from '../../shared/render-item.js';
import { transcriptToMarkdown, transcriptToStandaloneHtml } from '../../shared/transcript.js';
import type { MoziApi } from '../App.js';
import { useApp } from '../i18n.js';
import { AppIcon } from './AppIcon.js';
import { DesktopMenu, type DesktopMenuItem } from './DesktopMenu.js';

export interface ShareMenuProps {
  api: MoziApi;
  items: RenderItem[];
  title: string;
}

type Feedback = 'none' | 'copied' | 'exported' | 'failed';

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
  const [feedback, setFeedback] = React.useState<Feedback>('none');
  const timerRef = React.useRef<number | null>(null);

  const flash = (f: Feedback): void => {
    setFeedback(f);
    if (timerRef.current != null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setFeedback('none'), 2000);
  };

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
    try {
      await copyText(transcriptToMarkdown(props.items, props.title, labels()));
      flash('copied');
    } catch {
      flash('failed');
    }
  };

  const exportHtml = async (): Promise<void> => {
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

  const menuItems: DesktopMenuItem[] = [
    {
      id: 'copy-md',
      label: t('share.copyMd'),
      icon: 'copy',
      onSelect: () => {
        void copyMarkdown();
      },
    },
    {
      id: 'export-html',
      label: t('share.exportHtml'),
      icon: 'download',
      onSelect: () => {
        void exportHtml();
      },
    },
  ];

  return (
    <DesktopMenu
      items={menuItems}
      align="right"
      placement="bottom"
      ariaLabel={t('session.share')}
      triggerClassName="btn-ghost"
      trigger={
        <>
          <AppIcon name="share" />
          <span>{btnLabel}</span>
        </>
      }
    />
  );
}
