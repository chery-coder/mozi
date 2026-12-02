import * as React from 'react';
import { AppIcon } from './AppIcon.js';

export interface SideChatDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onSendMessage?: (msg: string) => void;
}

export const SideChatDrawer: React.FC<SideChatDrawerProps> = ({
  isOpen,
  onClose,
  onSendMessage,
}) => {
  const [messages, setMessages] = React.useState<
    Array<{ sender: 'user' | 'assistant'; text: string }>
  >([]);
  const [input, setInput] = React.useState('');

  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && isOpen) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSend = (): void => {
    const text = input.trim();
    if (!text) return;
    setMessages((prev) => [...prev, { sender: 'user', text }]);
    setInput('');
    onSendMessage?.(text);
    setTimeout(() => {
      setMessages((prev) => [
        ...prev,
        { sender: 'assistant', text: `${text}` },
      ]);
    }, 300);
  };

  return (
    <div className="side-drawer">
      <div className="drawer-head">
        <h2 className="drawer-title">侧边对话</h2>
        <div className="input-row-group">
          {messages.length > 0 ? (
            <button
              type="button"
              className="btn-icon"
              aria-label="清空"
              onClick={() => setMessages([])}
            >
              <AppIcon name="trash" />
            </button>
          ) : null}
          <button type="button" className="btn-icon" aria-label="关闭" onClick={onClose}>
            <AppIcon name="x" />
          </button>
        </div>
      </div>

      <div className="drawer-body">
        {messages.map((m, idx) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: 侧边会话顺序列表
          <div key={idx} className={`side-chat-msg ${m.sender}`}>
            {m.text}
          </div>
        ))}
      </div>

      <div className="drawer-footer">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleSend()}
          placeholder="输入消息"
          className="input-field"
        />
        <button
          type="button"
          className="btn-send-circle"
          aria-label="发送"
          disabled={!input.trim()}
          onClick={handleSend}
        >
          <AppIcon name="send" />
        </button>
      </div>
    </div>
  );
};
