import type * as React from 'react';
import { useApp } from '../i18n.js';
import { AppIcon } from './AppIcon.js';
import { Select } from './Select.js';

export interface SecurityPanelProps {
  sandboxLevel: 0 | 1 | 2 | 3;
  policyMode: string;
  approvalStats: { allow: number; deny: number };
  onSetSandboxLevel: (level: 0 | 1 | 2 | 3) => void;
}

export function SecurityPanel(props: SecurityPanelProps): React.ReactElement {
  const { t } = useApp();
  const total = props.approvalStats.allow + props.approvalStats.deny;
  const denyRate = total > 0 ? ((props.approvalStats.deny / total) * 100).toFixed(1) : '0.0';
  const sandboxOptions = [0, 1, 2, 3].map((l) => ({
    value: String(l),
    label: t(`sandbox.L${l}`),
  }));
  const en = (b: boolean): string => (b ? t('sec.sandbox.enabled') : t('sec.sandbox.disabled'));

  return (
    <div className="page-scroll">
      <div className="page-inner">
        <div className="page-head">
          <h1 className="page-title">{t('sec.title')}</h1>
        </div>

        <div className="flat-grid-2">
          <section className="flat-tile">
            <div className="flat-tile-head">
              <div className="flat-tile-title">
                <AppIcon name="lock" />
                <span>{t('sec.sandbox')}</span>
              </div>
            </div>
            <div className="kv-list">
              <div className="kv-row">
                <span className="kv-label">{t('sec.sandbox.process')}</span>
                <span className={props.sandboxLevel >= 1 ? 'kv-value accent' : 'kv-label'}>
                  {en(props.sandboxLevel >= 1)}
                </span>
              </div>
              <div className="kv-row">
                <span className="kv-label">{t('sec.sandbox.platform')}</span>
                <span className={props.sandboxLevel >= 2 ? 'kv-value accent' : 'kv-label'}>
                  {en(props.sandboxLevel >= 2)}
                </span>
              </div>
              <div className="kv-row">
                <span className="kv-label">{t('sec.sandbox.docker')}</span>
                <span className={props.sandboxLevel >= 3 ? 'kv-value accent' : 'kv-label'}>
                  {en(props.sandboxLevel >= 3)}
                </span>
              </div>
            </div>
            <Select
              style={{ width: '100%' }}
              value={String(props.sandboxLevel)}
              options={sandboxOptions}
              onChange={(v) => props.onSetSandboxLevel(Number(v) as 0 | 1 | 2 | 3)}
            />
          </section>

          <section className="flat-tile">
            <div className="flat-tile-head">
              <div className="flat-tile-title">
                <AppIcon name="shield" />
                <span>{t('sec.policy')}</span>
              </div>
            </div>
            <div className="kv-list">
              <div className="kv-row">
                <span className="kv-label">{t('sec.policy.mode')}</span>
                <span className="kv-value">{props.policyMode}</span>
              </div>
              <div className="kv-row">
                <span className="kv-label">{t('sec.policy.approved')}</span>
                <span className="kv-value accent">{props.approvalStats.allow}</span>
              </div>
              <div className="kv-row">
                <span className="kv-label">{t('sec.policy.denied')}</span>
                <span className="kv-value">{props.approvalStats.deny}</span>
              </div>
              <div className="kv-row">
                <span className="kv-label">{t('sec.policy.denyRate')}</span>
                <span className="kv-value">{denyRate}%</span>
              </div>
            </div>
          </section>

          <section className="flat-tile">
            <div className="flat-tile-head">
              <div className="flat-tile-title">
                <AppIcon name="key" />
                <span>{t('sec.keys')}</span>
              </div>
            </div>
            <div className="kv-list">
              <div className="kv-row">
                <span className="kv-label">{t('sec.keys.os')}</span>
                <span className="kv-value accent">{t('sec.sandbox.enabled')}</span>
              </div>
              <div className="kv-row">
                <span className="kv-label">{t('sec.keys.noLeak')}</span>
                <span className="kv-value">{t('sec.keys.yes')}</span>
              </div>
              <div className="kv-row">
                <span className="kv-label">{t('sec.keys.masked')}</span>
                <span className="kv-value">{t('sec.sandbox.enabled')}</span>
              </div>
            </div>
          </section>

          <section className="flat-tile">
            <div className="flat-tile-head">
              <div className="flat-tile-title">
                <AppIcon name="document" />
                <span>{t('sec.audit')}</span>
              </div>
            </div>
            <div className="kv-list">
              <div className="kv-row">
                <span className="kv-label">{t('sec.audit.log')}</span>
                <span className="kv-value accent">{t('sec.sandbox.enabled')}</span>
              </div>
              <div className="kv-row">
                <span className="kv-label">{t('sec.audit.persist')}</span>
                <span className="kv-value">events.jsonl</span>
              </div>
              <div className="kv-row">
                <span className="kv-label">{t('sec.audit.approval')}</span>
                <span className="kv-value">{t('sec.audit.complete')}</span>
              </div>
              <div className="kv-row">
                <span className="kv-label">{t('sec.audit.resume')}</span>
                <span className="kv-value">{t('sec.audit.supported')}</span>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
