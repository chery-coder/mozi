import type { QueuedPrompt } from '@mozi/protocol';
import * as React from 'react';
import type { MoziApi } from '../App.js';

export interface QueuePanelProps {
  api: MoziApi;
  sessionId: string;
  queue: QueuedPrompt[];
}

export function QueuePanel({ api, sessionId, queue }: QueuePanelProps): React.ReactElement | null {
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [editText, setEditText] = React.useState('');

  if (!queue || queue.length === 0) {
    return null;
  }

  const startEdit = (item: QueuedPrompt): void => {
    setEditingId(item.id);
    setEditText(item.text);
  };

  const saveEdit = async (queueId: string): Promise<void> => {
    if (!editText.trim()) return;
    await api.invoke('queue:update', { sessionId, queueId, text: editText.trim() });
    setEditingId(null);
  };

  const cancelEdit = (): void => {
    setEditingId(null);
  };

  const remove = async (queueId: string): Promise<void> => {
    await api.invoke('queue:remove', { sessionId, queueId });
    if (editingId === queueId) setEditingId(null);
  };

  const moveUp = async (idx: number): Promise<void> => {
    if (idx <= 0) return;
    const newQueue = [...queue];
    const temp = newQueue[idx - 1]!;
    newQueue[idx - 1] = newQueue[idx]!;
    newQueue[idx] = temp;
    const queueIds = newQueue.map((q) => q.id);
    await api.invoke('queue:reorder', { sessionId, queueIds });
  };

  const moveDown = async (idx: number): Promise<void> => {
    if (idx >= queue.length - 1) return;
    const newQueue = [...queue];
    const temp = newQueue[idx + 1]!;
    newQueue[idx + 1] = newQueue[idx]!;
    newQueue[idx] = temp;
    const queueIds = newQueue.map((q) => q.id);
    await api.invoke('queue:reorder', { sessionId, queueIds });
  };

  return (
    <div className="queue-panel">
      <div className="queue-panel-header">
        <span className="queue-panel-title">
          ⏳ 消息排队中（{queue.length} 条将在当前任务完成后自动发送）
        </span>
      </div>
      <div className="queue-panel-list">
        {queue.map((item, idx) => (
          <div key={item.id} className="queue-item">
            <div className="queue-item-header">
              <div className="queue-item-meta">
                <span className="queue-item-badge">排队 #{idx + 1}</span>
                <span className="queue-item-time">
                  {new Date(item.createdAt).toLocaleTimeString('zh-CN', {
                    hour12: false,
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  })}
                </span>
              </div>
              <div className="queue-item-actions">
                {editingId === item.id ? null : (
                  <>
                    <button
                      type="button"
                      className="queue-btn"
                      onClick={() => startEdit(item)}
                      title="编辑消息内容"
                    >
                      ✏️ 编辑
                    </button>
                    <button
                      type="button"
                      className="queue-btn"
                      disabled={idx === 0}
                      onClick={() => moveUp(idx)}
                      title="上移顺序"
                    >
                      ⬆️
                    </button>
                    <button
                      type="button"
                      className="queue-btn"
                      disabled={idx === queue.length - 1}
                      onClick={() => moveDown(idx)}
                      title="下移顺序"
                    >
                      ⬇️
                    </button>
                    <button
                      type="button"
                      className="queue-btn danger"
                      onClick={() => remove(item.id)}
                      title="撤销本条排队消息"
                    >
                      🗑️ 撤销
                    </button>
                  </>
                )}
              </div>
            </div>

            {editingId === item.id ? (
              <div className="queue-edit-box">
                <textarea
                  className="queue-edit-input"
                  value={editText}
                  onChange={(e) => setEditText(e.target.value)}
                  rows={3}
                />
                <div className="queue-edit-actions">
                  <button
                    type="button"
                    className="queue-edit-save-btn"
                    onClick={() => saveEdit(item.id)}
                  >
                    保存修改
                  </button>
                  <button type="button" className="queue-edit-cancel-btn" onClick={cancelEdit}>
                    取消
                  </button>
                </div>
              </div>
            ) : (
              <div className="queue-item-text">{item.text}</div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
