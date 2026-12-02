import type * as React from 'react';
import { AppIcon } from './AppIcon.js';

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
    <div className="voice-bar">
      <AppIcon name="mic" />
      <span className="token-value">{mode === 'voice' ? '语音对话' : '语音听写'}</span>
      <button
        type="button"
        className="btn-primary"
        onClick={() => {
          if (mode === 'dictation' && onDictationResult) {
            onDictationResult('语音听写文本');
          }
          onClose();
        }}
      >
        结束
      </button>
    </div>
  );
};
