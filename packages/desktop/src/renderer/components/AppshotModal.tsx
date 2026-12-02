import * as React from 'react';
import { AppIcon } from './AppIcon.js';

export interface AppshotData {
  windowTitle: string;
  accessibilityText: string;
  screenshotBase64?: string;
  timestamp: string;
}

export interface AppshotModalProps {
  isOpen: boolean;
  appshot: AppshotData | null;
  onClose: () => void;
  onSendToSession: (appshot: AppshotData, prompt: string) => void;
}

export const AppshotModal: React.FC<AppshotModalProps> = ({
  isOpen,
  appshot,
  onClose,
  onSendToSession,
}) => {
  const [userInstruction, setUserInstruction] = React.useState('');
  const [copiedText, setCopiedText] = React.useState(false);

  if (!isOpen || !appshot) return null;

  const handleSend = (): void => {
    const text = userInstruction.trim() || '分析当前窗口';
    onSendToSession(appshot, text);
    setUserInstruction('');
    onClose();
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-head">
          <h2 className="drawer-title">{appshot.windowTitle || '窗口快照'}</h2>
          <button type="button" className="btn-icon" aria-label="关闭" onClick={onClose}>
            <AppIcon name="x" />
          </button>
        </div>

        <div className="drawer-body">
          {appshot.screenshotBase64 ? (
            <img
              className="tool-image"
              src={appshot.screenshotBase64}
              alt={appshot.windowTitle}
            />
          ) : null}

          <div className="code-block intent-host">
            <div className="code-block-head">
              <span className="code-lang">UI Tree</span>
              <div className={`intent-actions${copiedText ? ' is-visible' : ''}`}>
                <button
                  type="button"
                  className="btn-icon"
                  aria-label="复制"
                  onClick={() => {
                    void navigator.clipboard.writeText(appshot.accessibilityText);
                    setCopiedText(true);
                    setTimeout(() => setCopiedText(false), 1800);
                  }}
                >
                  <AppIcon name={copiedText ? 'check' : 'copy'} />
                </button>
              </div>
            </div>
            <pre>{appshot.accessibilityText}</pre>
          </div>
        </div>

        <div className="drawer-footer">
          <input
            type="text"
            value={userInstruction}
            onChange={(e) => setUserInstruction(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSend()}
            placeholder="输入指令"
            className="input-field"
          />
          <button type="button" className="btn-primary" onClick={handleSend}>
            发送
          </button>
        </div>
      </div>
    </div>
  );
};
