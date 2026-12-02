import * as React from 'react';
import type { DiffHunkView } from '../../shared/diff-types.js';
import { AppIcon } from './AppIcon.js';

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
    <div className="approval-card">
      <div className="approval-header">
        <AppIcon name="shield" />
        <span className="approval-title">{props.toolName}</span>
      </div>

      {props.reason.kind === 'risk' ? (
        <div className="kv-list">
          {props.reason.segments.map((seg, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: 静态风险列表
            <div key={i} className="approval-body">
              {seg.text}
            </div>
          ))}
        </div>
      ) : null}

      {props.reason.kind === 'policy' ? (
        <div className="approval-body">{props.reason.detail}</div>
      ) : null}

      {props.reason.kind === 'manual' ? (
        <div className="approval-body">{props.reason.note}</div>
      ) : null}

      {hunks.length > 0 ? (
        <ul className="diff-list">
          {hunks.map((h) => (
            <li key={h.id} onClick={() => toggle(h.id)}>
              <label className="checkbox-label">
                <input type="checkbox" readOnly checked={selectedHunks.has(h.id)} />
                <span>{h.id}</span>
              </label>
              {h.oldLines.map((l, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: diff 静态行
                <div key={`o${i}`} className="diff-del">
                  - {l}
                </div>
              ))}
              {h.newLines.map((l, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: diff 静态行
                <div key={`n${i}`} className="diff-add">
                  + {l}
                </div>
              ))}
            </li>
          ))}
        </ul>
      ) : null}

      <div className="approval-actions">
        <label className="checkbox-label" style={{ marginRight: 'auto' }}>
          <input
            type="checkbox"
            checked={onceForSession}
            onChange={(e) => setOnce(e.target.checked)}
          />
          <span>本会话记住</span>
        </label>
        <button
          type="button"
          className="btn-sm"
          onClick={() => props.onResolve('deny')}
        >
          拒绝
        </button>
        <button
          type="button"
          className="btn-primary"
          onClick={() =>
            props.onResolve('allow', {
              ...(hunks.length ? { hunkIds: [...selectedHunks] } : {}),
              onceForSession,
            })
          }
        >
          允许
        </button>
      </div>
    </div>
  );
}
