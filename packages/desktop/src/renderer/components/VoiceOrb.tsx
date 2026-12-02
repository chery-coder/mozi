import React, { useEffect, useRef, useState } from 'react';

interface VoiceOrbProps {
  isListening: boolean;
  isSpeaking: boolean;
  transcript?: string;
  statusMessage?: string;
  onInterrupt: () => void;
  onToggleVoice: () => void;
  onAudioCaptured?: (audioBase64: string, mimeType: string) => void;
  onClose?: () => void;
}

export const VoiceOrb: React.FC<VoiceOrbProps> = ({
  isListening,
  isSpeaking,
  transcript,
  statusMessage,
  onInterrupt,
  onToggleVoice,
  onAudioCaptured,
  onClose,
}) => {
  const recorderRef = useRef<MediaRecorder | null>(null);
  const [recording, setRecording] = useState(false);

  useEffect(() => {
    if (!onClose) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleToggle = async () => {
    if (isSpeaking) {
      onInterrupt();
    }
    if (!recording && onAudioCaptured && typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mime = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
        const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
        const chunks: Blob[] = [];
        mr.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunks.push(ev.data);
        };
        mr.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          const blob = new Blob(chunks, { type: mr.mimeType || 'audio/webm' });
          const reader = new FileReader();
          reader.onloadend = () => {
            const dataUrl = typeof reader.result === 'string' ? reader.result : '';
            const b64 = dataUrl.includes(',') ? (dataUrl.split(',')[1] ?? '') : '';
            if (b64) onAudioCaptured(b64, blob.type || 'audio/webm');
          };
          reader.readAsDataURL(blob);
        };
        recorderRef.current = mr;
        mr.start();
        setRecording(true);
      } catch {
        // 麦克风权限不可用时仍触发上层状态切换
      }
    } else if (recording && recorderRef.current) {
      recorderRef.current.stop();
      recorderRef.current = null;
      setRecording(false);
    }
    onToggleVoice();
  };

  const activeListen = isListening || recording;

  return (
    <div className="voice-orb-wrap">
      <button
        type="button"
        onClick={() => void handleToggle()}
        aria-label={activeListen ? '停止语音收音' : '开始语音对话'}
        className={`voice-orb-btn${activeListen ? ' is-listening' : ''}`}
      >
        <div className="voice-orb-bars">
          {[40, 78, 56, 92, 60].map((h, i) => (
            <span
              key={i}
              className="voice-orb-bar"
              style={{
                height: isSpeaking
                  ? `${Math.max(30, h * (i % 2 === 0 ? 1 : 0.78))}%`
                  : activeListen
                    ? `${Math.max(35, h * 0.72)}%`
                    : '34%',
              }}
            />
          ))}
        </div>
      </button>

      <div className="voice-orb-copy">
        <p className="voice-orb-title">
          {isSpeaking ? '正在播报' : activeListen ? '正在聆听...' : '点击开始语音伴随'}
        </p>
        {statusMessage ? <p className="voice-orb-note">{statusMessage}</p> : null}
        {isSpeaking ? (
          <button type="button" onClick={onInterrupt} className="btn-secondary">
            打断播报
          </button>
        ) : null}
      </div>

      {transcript ? <div className="voice-orb-transcript">{transcript}</div> : null}

      {onClose ? (
        <button type="button" onClick={onClose} className="btn-secondary">
          关闭
        </button>
      ) : null}
    </div>
  );
};
