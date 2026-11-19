/**
 * 审批卡组件 — Mozi Studio 生产级 UI。
 */
import * as React from 'react';
import type { DiffHunkView } from '../../shared/diff-types.js';

export interface ApprovalCardProps {
  agentType?: string;
  toolName: string;
  reason:
    | { kind: 'policy'; ruleId: string; detail: string }
    | {
        kind: 'risk';
        segments: Array<{
          text: string;
          risk: string;
          color: 'green' | 'yellow' | 'red';
          matchedRule?: string;
        }>;
      }
    | { kind: 'manual'; note: string };
  diff?: { file: string; hunks: DiffHunkView[] };
  onResolve: (
    decision: 'allow' | 'deny',
    opts?: { hunkIds?: string[]; onceForSession?: boolean },
  ) => void;
}

function RiskSegments({
  segments,
}: {
  segments: Extract<ApprovalCardProps['reason'], { kind: 'risk' }>['segments'];
}): React.ReactElement {
  return (
    <ul
      style={{ listStyle: 'none', marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4 }}
    >
      {segments.map((seg, i) => {
        const cls =
          seg.color === 'red' ? 'risk-red' : seg.color === 'yellow' ? 'risk-yellow' : 'risk-green';
        const mark = seg.color === 'red' ? '✗' : seg.color === 'yellow' ? '⚠' : '·';
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: 风险分段为静态渲染列表，无重排/复用，索引 key 稳定。
          <li key={i} className={`risk-segment ${cls}`}>
            {mark} [{seg.risk}] {seg.text}
            {seg.matchedRule ? (
              <span style={{ marginLeft: 4, opacity: 0.6 }}>({seg.matchedRule})</span>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

export function ApprovalCard(props: ApprovalCardProps): React.ReactElement {
  const [selectedHunks, setSelectedHunks] = React.useState<Set<string>>(new Set());
  const [onceForSession, setOnce] = React.useState(false);
  const hunks = props.diff?.hunks ?? [];

  const toggle = (id: string): void => {
    setSelectedHunks((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="approval-panel approval-card">
      <div className="approval-header">
        <span className="approval-icon">⚠</span>
        {props.agentType ? <span className="agent-badge">Agent: {props.agentType}</span> : null}
        <span className="approval-title">Approval Required: {props.toolName}</span>
      </div>

      {props.reason.kind === 'risk' ? <RiskSegments segments={props.reason.segments} /> : null}
      {props.reason.kind === 'policy' ? (
        <div className="approval-body">
          {props.reason.detail} <span style={{ opacity: 0.6 }}>[{props.reason.ruleId}]</span>
        </div>
      ) : null}
      {props.reason.kind === 'manual' ? (
        <div className="approval-body">{props.reason.note}</div>
      ) : null}

      {hunks.length > 0 ? (
        <div className="diff-preview" style={{ padding: 0, overflow: 'hidden' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              borderBottom: '1px solid var(--border-subtle)',
              padding: '6px 12px',
              fontSize: 11.5,
              color: 'var(--tx-secondary)',
              background: 'var(--bg-surface)',
            }}
          >
            <span>Diff Review: {props.diff?.file}</span>
            <button
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--tx-primary)',
                cursor: 'pointer',
                fontSize: 11,
                textDecoration: 'underline',
              }}
              onClick={() =>
                setSelectedHunks(
                  selectedHunks.size === hunks.length ? new Set() : new Set(hunks.map((h) => h.id)),
                )
              }
            >
              {selectedHunks.size === hunks.length ? 'Deselect All' : 'Select All'}
            </button>
          </div>
          <ul style={{ maxHeight: 256, overflowY: 'auto', listStyle: 'none' }}>
            {hunks.map((h) => (
              <li
                key={h.id}
                style={{
                  cursor: 'pointer',
                  borderBottom: '1px solid var(--border-subtle)',
                  padding: '6px 12px',
                  fontSize: 12,
                }}
                onClick={() => toggle(h.id)}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                  <input type="checkbox" readOnly checked={selectedHunks.has(h.id)} />
                  <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--tx-muted)', fontSize: 11 }}>
                    {h.id} · {h.kind} · L{h.oldRange.startLine}-{h.oldRange.endLine} → L
                    {h.newRange.startLine}-{h.newRange.endLine}
                  </span>
                </div>
                <div style={{ paddingLeft: 20 }}>
                  {h.oldLines.map((l, i) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: diff 行静态展示
                    <div key={`o${i}`} className="diff-del">
                      - {l}
                    </div>
                  ))}
                  {h.newLines.map((l, i) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: diff 行静态展示
                    <div key={`n${i}`} className="diff-add">
                      + {l}
                    </div>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="approval-actions">
        <label className="checkbox-label" style={{ marginRight: 'auto' }}>
          <input
            type="checkbox"
            checked={onceForSession}
            onChange={(e) => setOnce(e.target.checked)}
          />
          Remember choice
        </label>
        <button className="btn-reject btn-deny" onClick={() => props.onResolve('deny')}>
          Deny
        </button>
        <button
          className="btn-approve"
          onClick={() =>
            props.onResolve('allow', {
              ...(hunks.length ? { hunkIds: [...selectedHunks] } : {}),
              onceForSession,
            })
          }
        >
          Approve{hunks.length ? ` (${selectedHunks.size} hunks)` : ''}
        </button>
      </div>
    </div>
  );
}
