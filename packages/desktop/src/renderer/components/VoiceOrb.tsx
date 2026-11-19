import React from 'react';

interface VoiceOrbProps {
  isListening: boolean;
  isSpeaking: boolean;
  transcript?: string;
  onInterrupt: () => void;
  onToggleVoice: () => void;
}

export const VoiceOrb: React.FC<VoiceOrbProps> = ({
  isListening,
  isSpeaking,
  transcript,
  onInterrupt,
  onToggleVoice,
}) => {
  return (
    <div className="flex flex-col items-center justify-center p-6 space-y-4 font-sans select-none">
      {/* 现代专业声学交互核心 */}
      <div
        onClick={onToggleVoice}
        className="relative w-20 h-20 rounded-2xl bg-zinc-900 border border-white/10 hover:border-white/20 flex items-center justify-center cursor-pointer transition-all duration-200 shadow-lg group"
      >
        {/* 声学动态波形条组 */}
        <div className="flex items-center space-x-1 h-8">
          {[40, 75, 55, 90, 60].map((h, i) => (
            <span
              key={i}
              className={`w-1 rounded-full transition-all duration-150 ${
                isSpeaking
                  ? 'bg-zinc-100 animate-pulse'
                  : isListening
                  ? 'bg-emerald-400'
                  : 'bg-zinc-600 group-hover:bg-zinc-400'
              }`}
              style={{
                height: isSpeaking
                  ? `${Math.max(25, (h * (i % 2 === 0 ? 1 : 0.8)))}%`
                  : isListening
                  ? `${Math.max(30, (h * 0.6))}%`
                  : '30%',
              }}
            />
          ))}
        </div>

        {/* 状态呼吸微边框 */}
        {(isSpeaking || isListening) && (
          <span className="absolute inset-0 rounded-2xl border border-white/15 animate-ping opacity-25" />
        )}
      </div>

      {/* 状态文字与打断指示 */}
      <div className="text-center space-y-1">
        <p className="text-xs font-medium text-zinc-300 tracking-tight">
          {isSpeaking ? 'Agent Speaking' : isListening ? 'Listening' : 'Click to start voice companion'}
        </p>
        {isSpeaking && (
          <button
            onClick={onInterrupt}
            className="text-[11px] text-zinc-500 hover:text-zinc-300 transition-colors"
          >
            Speak or click to interrupt
          </button>
        )}
      </div>

      {/* 转录文本指示条 */}
      {transcript && (
        <div className="max-w-md px-3.5 py-1.5 bg-zinc-900/80 rounded-lg text-xs text-zinc-300 border border-white/5 text-center font-mono">
          {transcript}
        </div>
      )}
    </div>
  );
};
