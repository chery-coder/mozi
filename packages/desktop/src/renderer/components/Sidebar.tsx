import type { SessionSummary } from '@mozi/protocol';
/**
 * 会话侧栏 — 极简中性底色分区，Reicon 图标，按意图显示次要操作。
 */
import * as React from 'react';
import { useApp } from '../i18n.js';
import { AppIcon, type AppIconName } from './AppIcon.js';

export type NavTab =
  | 'chat'
  | 'pulls'
  | 'schedule'
  | 'plugins'
  | 'skills'
  | 'security'
  | 'mobile'
  | 'subagents'
  | 'dashboard'
  | 'settings';

export interface SidebarProps {
  sessions: SessionSummary[];
  activeSessionId?: string;
  activeNav: NavTab;
  onNavChange: (nav: NavTab) => void;
  onSelect: (sessionId: string) => void;
  onNew: () => void;
  onDelete: (sessionId: string) => void;
  onFork: (sessionId: string) => void;
}

function groupByProject(
  sessions: SessionSummary[],
): Array<{ project: string; sessions: SessionSummary[] }> {
  const groups = new Map<string, SessionSummary[]>();
  for (const s of sessions) {
    const key = s.project ?? s.workspace ?? '其他';
    const list = groups.get(key);
    if (list) list.push(s);
    else groups.set(key, [s]);
  }
  return [...groups.entries()]
    .map(([project, ss]) => ({
      project,
      sessions: ss.sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')),
    }))
    .sort((a, b) => (b.sessions[0]?.updatedAt ?? '').localeCompare(a.sessions[0]?.updatedAt ?? ''));
}

export function Sidebar(props: SidebarProps): React.ReactElement {
  const { t } = useApp();
  const [collapsed, setCollapsed] = React.useState<Set<string>>(new Set());
  const groups = groupByProject(props.sessions);

  const navItems: Array<{ key: NavTab; label: string; icon: AppIconName }> = [
    { key: 'chat', label: t('nav.chat'), icon: 'message' },
    { key: 'pulls', label: t('nav.pulls'), icon: 'branch' },
    { key: 'schedule', label: t('nav.schedule'), icon: 'clock' },
    { key: 'mobile', label: t('nav.mobile'), icon: 'mobile' },
    { key: 'plugins', label: t('nav.plugins'), icon: 'box' },
    { key: 'skills', label: t('nav.skills'), icon: 'magic' },
    { key: 'security', label: t('nav.security'), icon: 'shield' },
    { key: 'subagents', label: t('nav.subagents'), icon: 'cpu' },
    { key: 'dashboard', label: t('nav.dashboard'), icon: 'chart' },
    { key: 'settings', label: t('nav.settings'), icon: 'settings' },
  ];

  const toggle = (project: string): void => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(project)) next.delete(project);
      else next.add(project);
      return next;
    });
  };

  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <div className="brand">
          <span className="brand-name">Mozi</span>
        </div>
        <button type="button" className="btn-new-task" onClick={props.onNew}>
          <AppIcon name="plus" />
          <span>{t('app.new').replace(/^\+\s*/, '')}</span>
        </button>
      </div>

      <nav className="sidebar-nav" aria-label="Primary">
        {navItems.map((item) => (
          <button
            type="button"
            key={item.key}
            className={`nav-item${props.activeNav === item.key ? ' active' : ''}`}
            onClick={() => props.onNavChange(item.key)}
          >
            <AppIcon name={item.icon} />
            <span>{item.label}</span>
          </button>
        ))}
      </nav>

      <div className="session-list">
        {groups.map((group) => {
          const isCollapsed = collapsed.has(group.project);
          const hasActive = group.sessions.some((s) => s.id === props.activeSessionId);
          return (
            <div key={group.project} className="project-group">
              <button
                type="button"
                className={`project-header${hasActive ? ' has-active' : ''}`}
                onClick={() => toggle(group.project)}
              >
                <AppIcon name={isCollapsed ? 'angleRight' : 'angleDown'} />
                <span className="project-name">{group.project}</span>
                <span className="project-count">{group.sessions.length}</span>
              </button>

              {!isCollapsed
                ? group.sessions.map((s) => {
                    const active = s.id === props.activeSessionId;
                    const label = s.model ?? s.id.slice(0, 12);
                    const timeStr = s.updatedAt?.slice(5, 16).replace('T', ' ') ?? '';
                    return (
                      <div
                        key={s.id}
                        className={`session-item intent-host${active ? ' active' : ''}`}
                        onClick={() => props.onSelect(s.id)}
                      >
                        <span
                          className={`session-state-dot${s.state === 'running' ? ' running' : ''}`}
                        />
                        <div className="session-item-main">
                          <div className="session-name">{label}</div>
                          {timeStr ? <div className="session-meta">{timeStr}</div> : null}
                        </div>
                        <div className="intent-actions">
                          <button
                            type="button"
                            className="btn-icon"
                            title="分支会话"
                            aria-label="分支会话"
                            onClick={(e) => {
                              e.stopPropagation();
                              props.onFork(s.id);
                            }}
                          >
                            <AppIcon name="branch" />
                          </button>
                          <button
                            type="button"
                            className="btn-icon"
                            title="删除会话"
                            aria-label="删除会话"
                            onClick={(e) => {
                              e.stopPropagation();
                              props.onDelete(s.id);
                            }}
                          >
                            <AppIcon name="trash" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                : null}
            </div>
          );
        })}

        {props.sessions.length === 0 ? (
          <div className="empty-list">{t('session.empty.list')}</div>
        ) : null}
      </div>
    </aside>
  );
}
