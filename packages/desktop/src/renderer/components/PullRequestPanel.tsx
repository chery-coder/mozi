import * as React from 'react';
import type { MoziApi } from '../App.js';
import { useApp } from '../i18n.js';
import { AppIcon } from './AppIcon.js';
import { Select } from './Select.js';

export interface PRInfo {
  id: number;
  title: string;
  branch: string;
  status: 'open' | 'merged' | 'closed' | 'draft';
  additions: number;
  deletions: number;
  changedFiles: number;
  author: string;
  updatedAt: string;
  project?: string;
  url?: string;
}

export interface WorkspaceOption {
  path: string;
  label: string;
}

export interface PullRequestPanelProps {
  api: MoziApi;
  activeWorkspace?: string;
  workspaces?: WorkspaceOption[];
  onPickWorkspace?: () => void;
  onSelect?: (prId: number) => void;
}

export function PullRequestPanel(props: PullRequestPanelProps): React.ReactElement {
  const { api, activeWorkspace, workspaces = [], onPickWorkspace, onSelect } = props;
  const { t } = useApp();

  const [selectedWorkspace, setSelectedWorkspace] = React.useState<string>(
    activeWorkspace || workspaces[0]?.path || '',
  );
  const [prs, setPrs] = React.useState<PRInfo[]>([]);
  const [loading, setLoading] = React.useState<boolean>(false);
  const [error, setError] = React.useState<string | null>(null);
  const [filter, setFilter] = React.useState<PRInfo['status'] | 'all'>('all');

  React.useEffect(() => {
    if (activeWorkspace && !selectedWorkspace) {
      setSelectedWorkspace(activeWorkspace);
    }
  }, [activeWorkspace, selectedWorkspace]);

  const loadPRs = React.useCallback(
    async (wsPath?: string) => {
      setLoading(true);
      setError(null);
      try {
        const res = (await api.invoke('pr:list', { workspacePath: wsPath })) as {
          ok: boolean;
          prs?: PRInfo[];
          error?: string;
        };
        if (res.ok && res.prs) {
          setPrs(res.prs);
        } else {
          setPrs([]);
          if (res.error) setError(res.error);
        }
      } catch (err: unknown) {
        setPrs([]);
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoading(false);
      }
    },
    [api],
  );

  React.useEffect(() => {
    void loadPRs(selectedWorkspace);
  }, [selectedWorkspace, loadPRs]);

  const STATUS_LABELS: Record<PRInfo['status'], string> = {
    open: t('pr.status.open'),
    merged: t('pr.status.merged'),
    closed: t('pr.status.closed'),
    draft: t('pr.status.draft'),
  };

  const filtered = prs.filter((pr) => filter === 'all' || pr.status === filter);

  const workspaceSelectOptions = React.useMemo(() => {
    const opts = workspaces.map((w) => ({ value: w.path, label: w.label }));
    if (selectedWorkspace && !opts.some((o) => o.value === selectedWorkspace)) {
      const folder = selectedWorkspace.replace(/\\/g, '/').split('/').pop() || selectedWorkspace;
      opts.unshift({ value: selectedWorkspace, label: folder });
    }
    opts.push({ value: '__PICK_NEW__', label: t('chat.plus.workspace') });
    return opts;
  }, [workspaces, selectedWorkspace, t]);

  return (
    <div className="page-scroll">
      <div className="page-inner">
        <div className="page-head">
          <h1 className="page-title">{t('pr.title')}</h1>
          <div className="input-row-group">
            <Select
              value={selectedWorkspace}
              options={workspaceSelectOptions}
              minWidth={200}
              onChange={(val) => {
                if (val === '__PICK_NEW__') onPickWorkspace?.();
                else setSelectedWorkspace(val);
              }}
            />
            <button
              type="button"
              className="btn-icon"
              onClick={() => void loadPRs(selectedWorkspace)}
              disabled={loading}
              aria-label="刷新"
            >
              <AppIcon name="refresh" />
            </button>
          </div>
        </div>

        <div className="toolbar-row">
          <div className="segmented-group">
            {(['all', 'open', 'merged', 'draft', 'closed'] as const).map((s) => (
              <button
                key={s}
                type="button"
                className={`segmented-btn${filter === s ? ' active' : ''}`}
                onClick={() => setFilter(s)}
              >
                {s === 'all' ? t('pr.filter.all') : STATUS_LABELS[s]}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="empty-state">
            <AppIcon name="clock" />
          </div>
        ) : error ? (
          <div className="empty-state">
            <AppIcon name="alertTriangle" />
            <div className="empty-state-title">{error}</div>
            <button
              type="button"
              className="btn-primary"
              onClick={() => void loadPRs(selectedWorkspace)}
            >
              重试
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="empty-state">
            <AppIcon name="branch" />
            <div className="empty-state-title">{t('pr.empty')}</div>
          </div>
        ) : (
          <div className="flat-list">
            {filtered.map((pr) => (
              <div
                key={pr.id}
                className="flat-row"
                style={{ cursor: pr.url ? 'pointer' : 'default' }}
                onClick={() => {
                  if (pr.url) window.open(pr.url, '_blank');
                  onSelect?.(pr.id);
                }}
              >
                <div className="flat-row-main">
                  <AppIcon name="branch" />
                  <div className="flat-row-text">
                    <div className="flat-row-title">{pr.title}</div>
                    <div className="flat-row-meta">
                      <span>#{pr.id}</span>
                      <span>{pr.branch}</span>
                      <span>+{pr.additions}</span>
                      <span>-{pr.deletions}</span>
                      <span>{pr.author}</span>
                    </div>
                  </div>
                </div>
                <span className={pr.status === 'open' ? 'kv-value accent' : 'kv-label'}>
                  {STATUS_LABELS[pr.status]}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
