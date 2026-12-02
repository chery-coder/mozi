import type { AgentEvent } from '@mozi/shared';
import * as React from 'react';
import { type RenderItem, eventToRenderItems } from '../../shared/render-item.js';
import type { SubAgentNode } from '../../shared/store.js';
import { AppIcon } from './AppIcon.js';

export interface SubAgentPanelProps {
  parentSessionId: string;
  nodes: SubAgentNode[];
  loadSubSession: (subSessionId: string) => Promise<AgentEvent[]>;
}

export function SubAgentPanel(props: SubAgentPanelProps): React.ReactElement {
  const [openSub, setOpenSub] = React.useState<string | null>(null);
  const [items, setItems] = React.useState<RenderItem[]>([]);

  const open = async (subSessionId: string): Promise<void> => {
    setOpenSub(subSessionId);
    const events = await props.loadSubSession(subSessionId);
    setItems(events.flatMap((e) => eventToRenderItems(e)));
  };

  return (
    <div className="subagent-view">
      <div className="subagent-tree">
        <h2 className="section-title">子智能体</h2>
        <div className="tree-node">
          <AppIcon name="cpu" />
          <span>主任务</span>
        </div>
        {props.nodes.map((n) => (
          <button
            type="button"
            key={n.subSessionId}
            className={`tree-node${openSub === n.subSessionId ? ' active' : ''}`}
            onClick={() => void open(n.subSessionId)}
          >
            <AppIcon name={n.state === 'completed' ? 'check' : 'activity'} />
            <span className="project-name">{n.subSessionId.split('/').pop()}</span>
            <span className="kv-label">{n.agentType}</span>
          </button>
        ))}
        {props.nodes.length === 0 ? <div className="kv-label">暂无子智能体</div> : null}
      </div>

      <div className="subagent-detail">
        {openSub ? (
          <>
            <h2 className="page-title">{openSub}</h2>
            <div className="flat-list">
              {items.map((it, i) => (
                <div key={`${it.id}-${i}`} className="flat-tile">
                  {it.kind === 'assistant' ? (
                    <div className="msg-assistant-text">{it.text}</div>
                  ) : it.kind === 'tool' ? (
                    <div className="kv-row">
                      <span className="tool-row-name">{it.name || it.callId}</span>
                      <span className="kv-label">{it.summary ?? it.state}</span>
                    </div>
                  ) : it.kind === 'user' ? (
                    <div className="msg-assistant-text">{it.text}</div>
                  ) : null}
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="empty-state">
            <AppIcon name="cpu" />
            <div className="empty-state-title">选择子智能体</div>
          </div>
        )}
      </div>
    </div>
  );
}
