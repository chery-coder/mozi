import React, { useState, useEffect } from 'react';

export interface SideChatDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onSendMessage?: (msg: string) => void;
}

export const SideChatDrawer: React.FC<SideChatDrawerProps> = ({ isOpen, onClose, onSendMessage }) => {
  const [messages, setMessages] = useState<{ sender: 'user' | 'assistant'; text: string; time: string }[]>([
    {
      sender: 'assistant',
      text: '我是侧边对话助手 (Side-Chat)。您可以在不打断主任务的情况下在此处独立提问、验证思路或对比代码。',
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [input, setInput] = useState('');

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSend = (textToSend?: string) => {
    const text = (textToSend || input).trim();
    if (!text) return;

    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setMessages((prev) => [...prev, { sender: 'user', text, time }]);
    setInput('');
    if (onSendMessage) onSendMessage(text);

    setTimeout(() => {
      setMessages((prev) => [
        ...prev,
        {
          sender: 'assistant',
          text: `[侧边回复] 关于 "${text}" 的独立思考与辅助结论已生成。`,
          time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    }, 500);
  };

  const handleClear = () => {
    setMessages([
      {
        sender: 'assistant',
        text: '对话记录已重置。随时发帖进行轻量侧边讨论。',
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
  };

  return (
    <div className="side-chat-drawer">
      {/* Drawer Header */}
      <div className="side-chat-header">
        <div className="side-chat-title-group">
          <span className="side-chat-badge">
            Side-Chat
          </span>
          <h3 className="text-sm font-semibold text-zinc-100" style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-0)' }}>侧边对话</h3>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            onClick={handleClear}
            className="btn-sm"
            style={{ fontSize: 11 }}
            title="清空侧边对话记录"
          >
            清空
          </button>
          <button
            type="button"
            onClick={onClose}
            className="activity-drawer-close"
            title="关闭侧边对话 (Esc)"
          >
            ✕
          </button>
        </div>
      </div>

      {/* Quick Prompt Tags */}
      <div style={{ padding: '8px 16px', background: 'var(--bg-3)', borderBottom: '1px solid var(--border-light)', display: 'flex', gap: 6, overflowX: 'auto' }}>
        {['💡 验证代码思路', '📝 词汇/缩写解释', '🔍 快速头脑风暴'].map((tag) => (
          <button
            key={tag}
            type="button"
            onClick={() => handleSend(tag)}
            className="settings-cat-tab"
            style={{ fontSize: 11, padding: '3px 10px' }}
          >
            {tag}
          </button>
        ))}
      </div>

      {/* Message List */}
      <div className="side-chat-body">
        {messages.map((m, idx) => (
          <div key={idx} style={{ display: 'flex', flexDirection: 'column', alignItems: m.sender === 'user' ? 'flex-end' : 'flex-start' }}>
            <div className={`side-chat-msg ${m.sender}`}>
              {m.text}
            </div>
            <span style={{ fontSize: 10, color: 'var(--text-3)', marginTop: 2, fontFamily: 'var(--font-mono)' }}>{m.time}</span>
          </div>
        ))}
      </div>

      {/* Footer Input */}
      <div className="side-chat-input-area">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleSend()}
          placeholder="发起侧边讨论 (Esc 或 ✕ 关闭)..."
          className="input-field"
          style={{ flex: 1, fontSize: 12 }}
        />
        <button
          type="button"
          onClick={() => handleSend()}
          className="btn-sm primary"
          style={{ padding: '6px 14px' }}
        >
          发送
        </button>
      </div>
    </div>
  );
};
