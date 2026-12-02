import type { DashboardStats } from '@mozi/protocol';
/**
 * 仪表盘 — 苹果极简数据排版：90% 中性灰 + 10% 单一强调色（峰值与核心数据），无副标题、无嵌套卡片。
 */
import type * as React from 'react';
import { useApp } from '../i18n.js';

export interface DashboardProps {
  stats: DashboardStats;
}

function BarChart({
  data,
  height = 120,
}: {
  data: Array<{ label: string; value: number }>;
  height?: number;
}): React.ReactElement {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="chart-bars">
      {data.map((d) => {
        const h = Math.max(8, Math.round((d.value / max) * height));
        const isPeak = d.value === max && max > 0;
        return (
          <div key={d.label} className="chart-col">
            <span className="chart-bar-val">
              {d.value >= 1000 ? `${(d.value / 1000).toFixed(0)}k` : String(d.value)}
            </span>
            <div className={`chart-bar${isPeak ? ' peak' : ''}`} style={{ height: h }} />
            <span className="chart-bar-label">{d.label.slice(5)}</span>
          </div>
        );
      })}
    </div>
  );
}

export function Dashboard(props: DashboardProps): React.ReactElement {
  const { t } = useApp();
  const { stats } = props;
  const tokenData = stats.tokensByDay.map((d) => ({ label: d.date, value: d.input + d.output }));
  const maxToolCount = Math.max(1, ...stats.toolCalls.map((tc) => tc.count));
  const maxCost = Math.max(0.01, ...stats.costByModel.map((c) => c.costUsd));
  const totalTokens = stats.tokensByDay.reduce((s, d) => s + d.input + d.output, 0);
  const totalToolCalls = stats.toolCalls.reduce((s, tc) => s + tc.count, 0);
  const totalCost = stats.costByModel.reduce((s, c) => s + c.costUsd, 0);
  const totalApprovals = stats.approvals.allow + stats.approvals.deny;
  const approvalRate =
    totalApprovals > 0 ? ((stats.approvals.deny / totalApprovals) * 100).toFixed(1) : '0.0';

  const fmt = (n: number): string =>
    n >= 1_000_000
      ? `${(n / 1_000_000).toFixed(2)}M`
      : n >= 1_000
        ? `${(n / 1_000).toFixed(1)}k`
        : String(n);

  return (
    <div className="page-scroll">
      <div className="page-inner">
        <div className="page-head">
          <h1 className="page-title">{t('dash.title')}</h1>
        </div>

        <div className="kpi-grid">
          <div className="kpi-item">
            <span className="kpi-label">{t('dash.stat.tokens')}</span>
            <span className="kpi-value accent">{fmt(totalTokens)}</span>
          </div>
          <div className="kpi-item">
            <span className="kpi-label">{t('dash.stat.tools')}</span>
            <span className="kpi-value">{totalToolCalls.toLocaleString()}</span>
          </div>
          <div className="kpi-item">
            <span className="kpi-label">{t('dash.stat.cost')}</span>
            <span className="kpi-value">${totalCost.toFixed(2)}</span>
          </div>
          <div className="kpi-item">
            <span className="kpi-label">{t('dash.stat.deny')}</span>
            <span className="kpi-value">{approvalRate}%</span>
          </div>
        </div>

        <div className="dash-two-col">
          <section className="section-block">
            <h2 className="section-title">{t('dash.panel.tokens')}</h2>
            {tokenData.length > 0 ? (
              <BarChart data={tokenData} />
            ) : (
              <div className="kv-label">{t('dash.empty')}</div>
            )}
          </section>

          <section className="section-block">
            <h2 className="section-title">{t('dash.panel.tools')}</h2>
            {stats.toolCalls.length > 0 ? (
              <ul className="metric-bar-list">
                {stats.toolCalls.map((tc, idx) => (
                  <li key={tc.name} className="metric-bar-row">
                    <span className="metric-bar-name">{tc.name}</span>
                    <div className="metric-bar-track">
                      <div
                        className={`metric-bar-fill${idx === 0 ? ' accent' : ''}`}
                        style={{ width: `${(tc.count / maxToolCount) * 100}%` }}
                      />
                    </div>
                    <span className="metric-bar-num">{tc.count}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="kv-label">{t('dash.empty')}</div>
            )}
          </section>
        </div>

        <div className="dash-two-col">
          <section className="section-block">
            <h2 className="section-title">{t('dash.panel.approvals')}</h2>
            <div className="kv-list">
              <div className="kv-row">
                <span className="kv-label">{t('dash.approval.allow')}</span>
                <span className="kv-value accent">{stats.approvals.allow}</span>
              </div>
              <div className="kv-row">
                <span className="kv-label">{t('dash.approval.deny')}</span>
                <span className="kv-value">{stats.approvals.deny}</span>
              </div>
            </div>
          </section>

          <section className="section-block">
            <h2 className="section-title">{t('dash.panel.cost')}</h2>
            {stats.costByModel.length > 0 ? (
              <ul className="metric-bar-list">
                {stats.costByModel.map((c, idx) => (
                  <li key={c.model} className="metric-bar-row">
                    <span className="metric-bar-name">{c.model}</span>
                    <div className="metric-bar-track">
                      <div
                        className={`metric-bar-fill${idx === 0 ? ' accent' : ''}`}
                        style={{ width: `${(c.costUsd / maxCost) * 100}%` }}
                      />
                    </div>
                    <span className="metric-bar-num">${c.costUsd.toFixed(4)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="kv-label">{t('dash.empty')}</div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
