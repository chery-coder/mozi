import React, { useState } from 'react';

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
  const [userInstruction, setUserInstruction] = useState('');
  const [copiedText, setCopiedText] = useState(false);

  if (!isOpen || !appshot) return null;

  const handleSend = (preset?: string) => {
    const text = preset || userInstruction || '请分析当前屏幕应用窗口内容并协助处理';
    onSendToSession(appshot, text);
    setUserInstruction('');
    onClose();
  };

  const handleCopyText = () => {
    void navigator.clipboard.writeText(appshot.accessibilityText);
    setCopiedText(true);
    setTimeout(() => setCopiedText(false), 2000);
  };

  return (
    <div className="drawer-overlay">
      <div className="modal-box" style={{ maxWidth: 640 }}>
        {/* Header */}
        <div className="side-chat-header">
          <div className="side-chat-title-group" style={{ maxWidth: 480 }}>
            <span className="side-chat-badge">
              Appshots (Alt+Alt)
            </span>
            <h3 style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-0)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {appshot.windowTitle || '前台应用窗口快照'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="activity-drawer-close"
          >
            ✕
          </button>
        </div>

        {/* Content Body */}
        <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14, maxHeight: '60vh', overflowY: 'auto' }}>
          {appshot.screenshotBase64 ? (
            <div style={{ borderRadius: 'var(--radius)', border: '1px solid var(--border)', overflow: 'hidden', background: '#000' }}>
              <img
                src={appshot.screenshotBase64}
                alt="Appshot Preview"
                style={{ width: '100%', objectFit: 'contain', maxHeight: 240 }}
              />
            </div>
          ) : (
            <div style={{ width: '100%', height: 140, background: 'var(--bg-3)', borderRadius: 'var(--radius)', border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, color: 'var(--text-2)', flexDirection: 'column', gap: 6 }}>
              <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, color: 'var(--primary)' }}>[APPSHOT]</span>
              <span>前台应用画面已截取并捕获 Accessibility 结构文本</span>
            </div>
          )}

          {/* Quick Presets */}
          <div style={{ display: 'flex', gap: 8 }}>
            {['分析界面错误定位', '提取可访问性文本', '转换设计为实现代码'].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => handleSend(preset)}
                className="settings-cat-tab"
                style={{ fontSize: 11, padding: '4px 12px' }}
              >
                {preset}
              </button>
            ))}
          </div>

          <div style={{ background: 'var(--bg-3)', padding: 14, borderRadius: 'var(--radius)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 11, color: 'var(--text-2)', fontFamily: 'var(--font-mono)', display: 'flex', alignItems: 'center', gap: 6 }}>
                <span className="status-dot running" style={{ width: 6, height: 6 }} />
                可访问性文本 (Accessibility UI Tree)
              </span>
              <button
                type="button"
                onClick={handleCopyText}
                className="btn-sm"
                style={{ fontSize: 11 }}
              >
                {copiedText ? '已复制 ✓' : '复制文本'}
              </button>
            </div>
            <pre style={{ fontSize: 12, fontFamily: 'var(--font-mono)', color: 'var(--text-1)', maxHeight: 120, overflowY: 'auto', whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>
              {appshot.accessibilityText || '未发现提取文本或正在提取中...'}
            </pre>
          </div>
        </div>

        {/* Footer Input */}
        <div style={{ padding: 16, background: 'var(--bg-1)', borderTop: '1px solid var(--border-light)', display: 'flex', gap: 8 }}>
          <input
            type="text"
            value={userInstruction}
            onChange={(e) => setUserInstruction(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSend()}
            placeholder="针对当前应用窗口提出问题或操作要求..."
            className="input-field"
            style={{ flex: 1, fontSize: 12 }}
          />
          <button
            type="button"
            onClick={() => handleSend()}
            className="btn-sm primary"
            style={{ padding: '6px 16px' }}
          >
            发送至对话
          </button>
        </div>
      </div>
    </div>
  );
};
