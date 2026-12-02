import React, { useEffect, useState } from 'react';
import type { ActiveAppContext } from '@mozi/shared';

interface QuickPromptBarProps {
  activeApp: ActiveAppContext;
  onSubmit: (prompt: string, context: ActiveAppContext) => void;
  onClose: () => void;
}

export const QuickPromptBar: React.FC<QuickPromptBarProps> = ({
  activeApp,
  onSubmit,
  onClose,
}) => {
  const [input, setInput] = useState('');

  useEffect(() => {
    const onWinKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onWinKey);
    return () => window.removeEventListener('keydown', onWinKey);
  }, [onClose]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (input.trim()) {
        onSubmit(input.trim(), activeApp);
        setInput('');
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <div
      className="companion-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div role="dialog" aria-modal="true" aria-label="Mozi Quick Prompt" className="quick-prompt-dialog">
        <div className="quick-prompt-row">
          <input
            autoFocus
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="输入指令，自动携带当前应用上下文..."
            className="quick-prompt-input"
          />
          <button
            type="button"
            onClick={() => {
              if (input.trim()) {
                onSubmit(input.trim(), activeApp);
                setInput('');
              }
            }}
            className="btn-primary"
          >
            发送
          </button>
          <button type="button" onClick={onClose} className="btn-secondary">
            关闭
          </button>
        </div>

        <div className="quick-prompt-footer">
          <div className="quick-prompt-ctx">
            <span className="quick-prompt-dot" />
            <span className="quick-prompt-app">{activeApp.appName}</span>
            <span className="quick-prompt-file">
              {activeApp.activeFilePath || activeApp.windowTitle}
            </span>
            {activeApp.selectedText ? (
              <span className="quick-prompt-chars">({activeApp.selectedText.length} chars)</span>
            ) : null}
          </div>
          <span className="quick-prompt-kbd">Alt+Space · Esc</span>
        </div>
      </div>
    </div>
  );
};
