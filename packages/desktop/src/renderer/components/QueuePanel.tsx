import type { QueuedPrompt } from '@mozi/protocol';
import * as React from 'react';
import type { MoziApi } from '../App.js';
import { AppIcon } from './AppIcon.js';

export interface QueuePanelProps {
  api: MoziApi;
  sessionId: string;
  queue: QueuedPrompt[];
}

export function QueuePanel({
  api,
  sessionId,
  queue,
}: QueuePanelProps): React.ReactElement | null {
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editText, setEditText] = React.useState('');

  if (!queue || queue.length === 0) return null;

  const startEdit = (item: QueuedPrompt): void => {
    setEditingId(item.id);
    setEditText(item.text);
  };

  const saveEdit = async (queueId: string): Promise<void> => {
    if (!editText.trim()) return;
    await api.invoke('queue:update', { sessionId, queueId, text: editText.trim() });
    setEditingId(null);
  };

  const remove = async (queueId: string): Promise<void> => {
    await api.invoke('queue:remove', { sessionId, queueId });
    if (editingId === queueId) setEditingId(null);
  };

  const move = async (idx: number, delta: -1 | 1): Promise<void> => {
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= queue.length) return;
    const nextQueue = [...queue];
    const tmp = nextQueue[nextIdx]!;
    nextQueue[nextIdx] = nextQueue[idx]!;
    nextQueue[idx] = tmp;
    await api.invoke('queue:reorder', { sessionId, queueIds: nextQueue.map((q) => q.id) });
  };

  return (
    <div className="queue-panel">
      {queue.map((item, idx) => (
        <div key={item.id} className="queue-item intent-host">
          <div className="queue-item-head">
            <span className="kv-label">#{idx + 1}</span>
            {editingId === item.id ? null : (
              <div className="intent-actions">
                <button
                  type="button"
                  className="btn-icon"
                  aria-label="编辑"
                  onClick={() => startEdit(item)}
                >
                  <AppIcon name="edit" />
                </button>
                <button
                  type="button"
                  className="btn-icon"
                  aria-label="上移"
                  disabled={idx === 0}
                  onClick={() => void move(idx, -1)}
                >
                  <AppIcon name="arrowUp" />
                </button>
                <button
                  type="button"
                  className="btn-icon"
                  aria-label="下移"
                  disabled={idx === queue.length - 1}
                  onClick={() => void move(idx, 1)}
                >
                  <AppIcon name="arrowDown" />
                </button>
                <button
                  type="button"
                  className="btn-icon"
                  aria-label="移除"
                  onClick={() => void remove(item.id)}
                >
                  <AppIcon name="trash" />
                </button>
              </div>
            )}
          </div>

          {editingId === item.id ? (
            <div className="form-stack">
              <textarea
                className="input-field"
                value={editText}
                onChange={(e) => setEditText(e.target.value)}
                rows={3}
              />
              <div className="form-actions">
                <button
                  type="button"
                  className="btn-sm"
                  onClick={() => setEditingId(null)}
                >
                  取消
                </button>
                <button
                  type="button"
                  className="btn-sm primary"
                  onClick={() => void saveEdit(item.id)}
                >
                  保存
                </button>
              </div>
            </div>
          ) : (
            <div className="queue-item-text">{item.text}</div>
          )}
        </div>
      ))}
    </div>
  );
}
