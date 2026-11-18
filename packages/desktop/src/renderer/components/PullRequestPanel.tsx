/**
 * Pull Request 管理面板 — Mozi Studio
 * 真实 GitHub CLI / Git PR 差异与状态列表（支持多工作区切换）。
 */
import * as React from 'react';
import type { MoziApi } from '../App.js';
import { useApp } from '../i18n.js';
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
  const [ghMissing, setGhMissing] = React.useState<boolean>(false);
  const [repoName, setRepoName] = React.useState<string>('');
  const [filter, setFilter] = React.useState<PRInfo['status'] | 'all'>('all');

  // 当外部选中的 activeWorkspace 变化且组件挂载时自动同步
  React.useEffect(() => {
    if (activeWorkspace && !selectedWorkspace) {
      setSelectedWorkspace(activeWorkspace);
    }
  }, [activeWorkspace, selectedWorkspace]);

  const loadPRs = React.useCallback(
    async (wsPath?: string) => {
      setLoading(true);
      setError(null);
      setGhMissing(false);
      try {
        const res = (await api.invoke('pr:list', { workspacePath: wsPath })) as {
          ok: boolean;
          prs?: PRInfo[];
          workspacePath?: string;
          repoName?: string;
          error?: string;
          ghMissing?: boolean;
        };
        if (res.ok && res.prs) {
          setPrs(res.prs);
          if (res.repoName) setRepoName(res.repoName);
        } else {
          setPrs([]);
          if (res.error) setError(res.error);
          if (res.ghMissing) setGhMissing(true);
          if (res.repoName) setRepoName(res.repoName);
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
    open: t('pr.status.open') || '进行中 (Open)',
    merged: t('pr.status.merged') || '已合并 (Merged)',
    closed: t('pr.status.closed') || '已关闭 (Closed)',
    draft: t('pr.status.draft') || '草稿 (Draft)',
  };

  const filtered = prs.filter((pr) => filter === 'all' || pr.status === filter);
  const counts = {
    all: prs.length,
    open: prs.filter((p) => p.status === 'open').length,
    merged: prs.filter((p) => p.status === 'merged').length,
    draft: prs.filter((p) => p.status === 'draft').length,
    closed: prs.filter((p) => p.status === 'closed').length,
  };

  // 拼接下拉框选项（已知工作区 + 打开新工作区）
  const workspaceSelectOptions = React.useMemo(() => {
    const opts = workspaces.map((w) => ({
      value: w.path,
      label: `📁 ${w.label}`,
      hint: w.path,
    }));
    if (selectedWorkspace && !opts.some((o) => o.value === selectedWorkspace)) {
      const folder = selectedWorkspace.replace(/\\/g, '/').split('/').pop() || selectedWorkspace;
      opts.unshift({
        value: selectedWorkspace,
        label: `📁 ${folder}`,
        hint: selectedWorkspace,
      });
    }
    opts.push({
      value: '__PICK_NEW__',
      label: '📂 + 打开其他本地仓库文件夹...',
      hint: '浏览并选择本地 Git 项目',
    });
    return opts;
  }, [workspaces, selectedWorkspace]);

  return (
    <div className="page-container">
      {/* 头部与工作区选择器 */}
      <div className="page-header-row" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
        <div>
          <div className="page-title">{t('pr.title') || 'Pull Requests (代码拉取请求)'}</div>
          <div className="page-subtitle">
            {t('pr.subtitle') || '查看与管理本地仓库的 Pull Requests 列表及分支状态'}
          </div>
        </div>

        {/* 顶部工作区切换器 */}
        <div className="pr-workspace-switcher" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 13, color: 'var(--text-2)', fontWeight: 500 }}>当前工作区:</span>
          <Select
            value={selectedWorkspace}
            options={workspaceSelectOptions}
            minWidth={240}
            onChange={(val) => {
              if (val === '__PICK_NEW__') {
                if (onPickWorkspace) onPickWorkspace();
              } else {
                setSelectedWorkspace(val);
              }
            }}
          />
          <button
            type="button"
            className="pr-refresh-btn"
            onClick={() => void loadPRs(selectedWorkspace)}
            disabled={loading}
            title="刷新 PR 列表"
          >
            {loading ? '⏳' : '🔄'} 刷新
          </button>
        </div>
      </div>

      {/* 状态过滤与快捷按钮 */}
      <div className="page-toolbar" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: 6 }}>
          {(['all', 'open', 'merged', 'draft', 'closed'] as const).map((s) => (
            <button
              key={s}
              type="button"
              className={`skill-filter-btn ${filter === s ? 'active' : ''}`}
              onClick={() => setFilter(s)}
            >
              {s === 'all'
                ? `全部 (${counts.all})`
                : s === 'open'
                  ? `Open (${counts.open})`
                  : s === 'merged'
                    ? `Merged (${counts.merged})`
                    : s === 'draft'
                      ? `Draft (${counts.draft})`
                      : `Closed (${counts.closed})`}
            </button>
          ))}
        </div>

        {selectedWorkspace && (
          <div className="pr-workspace-badge" style={{ fontSize: 12, color: 'var(--text-3)' }}>
            仓库: <code style={{ color: 'var(--primary)' }}>{repoName || selectedWorkspace}</code>
          </div>
        )}
      </div>

      {/* 内容区域 */}
      <div className="pr-list" style={{ marginTop: 12 }}>
        {loading ? (
          <div className="empty-state">
            <div className="empty-state-icon">⏳</div>
            <div className="empty-state-text">正在从 GitHub / CLI 获取 PR 列表中...</div>
          </div>
        ) : error ? (
          <div className="empty-state" style={{ background: 'var(--bg-2)', padding: 24, borderRadius: 'var(--radius)', border: '1px solid var(--border)' }}>
            <div className="empty-state-icon">{ghMissing ? '🛠️' : '⚠️'}</div>
            <div className="empty-state-text" style={{ color: 'var(--warning)', fontWeight: 600, marginBottom: 8 }}>
              {error}
            </div>
            {ghMissing && (
              <div style={{ fontSize: 13, color: 'var(--text-2)', maxWidth: 480, margin: '0 auto', textAlign: 'left', lineHeight: 1.6 }}>
                💡 <b>使用提示：</b>
                <br />
                1. 确保已安装 <a href="https://cli.github.com" target="_blank" rel="noreferrer" style={{ color: 'var(--primary)' }}>GitHub CLI (gh)</a>
                <br />
                2. 在终端运行 <code style={{ color: 'var(--cyan)' }}>gh auth login</code> 授权登录 GitHub
                <br />
                3. 或点击上方“当前工作区”切换到包含 GitHub 远程仓库的文件夹。
              </div>
            )}
            <div style={{ marginTop: 16 }}>
              <button
                type="button"
                className="pr-refresh-btn"
                onClick={() => void loadPRs(selectedWorkspace)}
                style={{ padding: '6px 16px', background: 'var(--primary-bg)', color: 'var(--primary)', border: '1px solid var(--primary)' }}
              >
                重试加载
              </button>
            </div>
          </div>
        ) : filtered.length === 0 ? (
          <div className="empty-state">
            <div className="empty-state-icon">🔀</div>
            <div className="empty-state-text">
              {prs.length === 0
                ? `工作区 (${repoName || '当前仓库'}) 暂无 Open/Active 的 Pull Request`
                : '当前筛选条件下暂无 Pull Request'}
            </div>
          </div>
        ) : (
          filtered.map((pr) => (
            <div
              key={pr.id}
              className="pr-card"
              onClick={() => {
                if (pr.url) {
                  window.open(pr.url, '_blank');
                }
                if (onSelect) onSelect(pr.id);
              }}
              style={{ cursor: pr.url ? 'pointer' : 'default' }}
              title={pr.url ? `点击在浏览器中打开 ${pr.url}` : undefined}
            >
              <div className="pr-card-top" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span className={`pr-status-dot ${pr.status}`} />
                <span className="pr-title" style={{ fontWeight: 600, fontSize: 14, color: 'var(--text-0)' }}>
                  {pr.title}
                </span>
                <span className="pr-number" style={{ color: 'var(--text-3)', fontSize: 12 }}>
                  #{pr.id}
                </span>
                {pr.url && (
                  <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--primary-dim)' }}>
                    ↗ 网页
                  </span>
                )}
              </div>

              <div className="pr-meta" style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 8, fontSize: 12, color: 'var(--text-2)' }}>
                <span className="pr-branch" style={{ background: 'var(--bg-hover)', padding: '2px 8px', borderRadius: 4, fontFamily: 'var(--font-mono)' }}>
                  🌱 {pr.branch}
                </span>
                <span className="file-change-add" style={{ color: 'var(--success)' }}>
                  +{pr.additions}
                </span>
                <span className="file-change-del" style={{ color: 'var(--danger)' }}>
                  -{pr.deletions}
                </span>
                <span>📄 {pr.changedFiles} 个变更文件</span>
                <span>👤 {pr.author}</span>
                <span>🕒 {pr.updatedAt ? pr.updatedAt.slice(0, 10) : ''}</span>
                <span
                  className={`pr-badge ${pr.status}`}
                  style={{
                    marginLeft: 'auto',
                    padding: '2px 8px',
                    borderRadius: 12,
                    fontSize: 11,
                    fontWeight: 600,
                  }}
                >
                  {STATUS_LABELS[pr.status]}
                </span>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
