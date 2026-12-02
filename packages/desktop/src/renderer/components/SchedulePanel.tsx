import type { ScheduleTaskInfo } from '@mozi/protocol';
import * as React from 'react';
import { useApp } from '../i18n.js';
import { AppIcon } from './AppIcon.js';

interface Draft {
  name: string;
  cron: string;
  prompt: string;
  workspace: string;
  policyMode: 'readonly' | 'allowlist' | 'full';
  notify: boolean;
}

const EMPTY_DRAFT: Draft = {
  name: '',
  cron: '0 9 * * *',
  prompt: '',
  workspace: '',
  policyMode: 'readonly',
  notify: true,
};

const POLICY_LABELS: Record<Draft['policyMode'], string> = {
  readonly: '只读',
  allowlist: '白名单',
  full: '完全放开',
};

export interface SchedulePanelProps {
  tasks: ScheduleTaskInfo[];
  runningIds: string[];
  onCreate: (req: {
    name: string;
    cron: string;
    prompt: string;
    workspace: string;
    policyMode: Draft['policyMode'];
    notify: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
  onToggle: (id: string) => void;
  onDelete: (id: string) => void;
  onRunNow: (id: string) => void;
  onPickWorkspace: () => Promise<string | null>;
}

export function SchedulePanel(props: SchedulePanelProps): React.ReactElement {
  const { t } = useApp();
  const [showForm, setShowForm] = React.useState(false);
  const [draft, setDraft] = React.useState<Draft>(EMPTY_DRAFT);
  const [formError, setFormError] = React.useState('');
  const [creating, setCreating] = React.useState(false);

  const set = (patch: Partial<Draft>): void => {
    setDraft((p) => ({ ...p, ...patch }));
  };

  const submit = async (): Promise<void> => {
    setFormError('');
    setCreating(true);
    try {
      const r = await props.onCreate(draft);
      if (r.ok) {
        setDraft(EMPTY_DRAFT);
        setShowForm(false);
      } else {
        setFormError(r.error ?? t('sched.form.error'));
      }
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="page-scroll">
      <div className="page-inner">
        <div className="page-head">
          <h1 className="page-title">{t('sched.title')}</h1>
          <button
            type="button"
            className="btn-primary"
            onClick={() => setShowForm(!showForm)}
          >
            <AppIcon name={showForm ? 'x' : 'plus'} />
            <span>{showForm ? t('sched.form.cancel') : t('sched.create')}</span>
          </button>
        </div>

        {showForm ? (
          <div className="form-stack">
            <input
              className="input-field"
              placeholder={t('sched.form.name')}
              value={draft.name}
              onChange={(e) => set({ name: e.target.value })}
            />
            <input
              className="input-field"
              style={{ fontFamily: 'var(--font-mono)' }}
              placeholder="0 9 * * *"
              value={draft.cron}
              onChange={(e) => set({ cron: e.target.value })}
            />
            <textarea
              className="input-field"
              rows={3}
              placeholder={t('sched.form.prompt')}
              value={draft.prompt}
              onChange={(e) => set({ prompt: e.target.value })}
            />
            <div className="input-row-group">
              <input
                className="input-field"
                placeholder={t('sched.form.workspace')}
                value={draft.workspace}
                onChange={(e) => set({ workspace: e.target.value })}
              />
              <button
                type="button"
                className="btn-sm"
                onClick={() =>
                  void props.onPickWorkspace().then((p) => {
                    if (p) set({ workspace: p });
                  })
                }
              >
                {t('sched.form.browse')}
              </button>
            </div>
            <div className="toolbar-row">
              <div className="segmented-group">
                {(['readonly', 'allowlist', 'full'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`segmented-btn${draft.policyMode === m ? ' active' : ''}`}
                    onClick={() => set({ policyMode: m })}
                  >
                    {POLICY_LABELS[m]}
                  </button>
                ))}
              </div>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={draft.notify}
                  onChange={(e) => set({ notify: e.target.checked })}
                />
                <span>{t('sched.form.notify')}</span>
              </label>
            </div>
            {formError ? <div className="form-error">{formError}</div> : null}
            <div className="form-actions">
              <button
                type="button"
                className="btn-sm"
                onClick={() => {
                  setShowForm(false);
                  setFormError('');
                }}
              >
                {t('sched.form.cancel')}
              </button>
              <button
                type="button"
                className="btn-primary"
                disabled={creating}
                onClick={() => void submit()}
              >
                {creating ? t('sched.form.creating') : t('sched.form.submit')}
              </button>
            </div>
          </div>
        ) : null}

        {props.tasks.length === 0 ? (
          <div className="empty-state">
            <AppIcon name="clock" />
            <div className="empty-state-title">{t('sched.empty.title')}</div>
          </div>
        ) : (
          <div className="flat-list">
            {props.tasks.map((task) => {
              const running = props.runningIds.includes(task.id);
              return (
                <div
                  key={task.id}
                  className={`flat-row intent-host${task.enabled ? '' : ' disabled'}`}
                >
                  <div className="flat-row-main">
                    <AppIcon name={running ? 'activity' : 'clock'} />
                    <div className="flat-row-text">
                      <div className="flat-row-title">{task.name}</div>
                      <div className="flat-row-meta">
                        <span style={{ fontFamily: 'var(--font-mono)' }}>{task.cron}</span>
                        <span>{new Date(task.nextRun).toLocaleString()}</span>
                      </div>
                    </div>
                  </div>

                  <div className={`intent-actions${running ? ' is-visible' : ''}`}>
                    <button
                      type="button"
                      className="btn-icon"
                      disabled={running}
                      aria-label={t('sched.runNow')}
                      onClick={() => props.onRunNow(task.id)}
                    >
                      <AppIcon name="play" />
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      aria-label={t('sched.delete')}
                      onClick={() => props.onDelete(task.id)}
                    >
                      <AppIcon name="trash" />
                    </button>
                  </div>

                  <label className="ui-switch">
                    <input
                      type="checkbox"
                      checked={task.enabled}
                      onChange={() => props.onToggle(task.id)}
                    />
                    <span className="ui-switch-track" />
                  </label>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
