import React from 'react';

export interface VoiceDictationBarProps {
  mode: 'none' | 'voice' | 'dictation';
  onClose: () => void;
  onDictationResult?: (text: string) => void;
}

export const VoiceDictationBar: React.FC<VoiceDictationBarProps> = ({
  mode,
  onClose,
  onDictationResult,
}) => {
  if (mode === 'none') return null;

  return (
    <div className="voice-dictation-bar">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span className="status-dot running" style={{ width: 8, height: 8 }} />
        <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--text-0)' }}>
          {mode === 'voice' ? '实时语音模式 (GPT-Live 协同中...)' : '语音听写模式 (正在转文字...)'}
        </span>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 3, height: 16 }}>
        <div style={{ width: 3, height: 16, background: 'var(--primary)', borderRadius: 2 }} />
        <div style={{ width: 3, height: 10, background: 'var(--primary)', opacity: 0.7, borderRadius: 2 }} />
        <div style={{ width: 3, height: 16, background: 'var(--primary)', borderRadius: 2 }} />
      </div>

      <button
        type="button"
        onClick={() => {
          if (mode === 'dictation' && onDictationResult) {
            onDictationResult('语音听写输入的测试文本内容');
          }
          onClose();
        }}
        className="btn-sm primary"
        style={{ borderRadius: 16, padding: '3px 12px', fontSize: 11 }}
      >
        结束
      </button>
    </div>
  );
};
