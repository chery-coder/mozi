import React, { useState } from 'react';
import type { ActiveAppContext } from '@mozi/shared';

interface QuickPromptBarProps {
  activeApp: ActiveAppContext;
  onSubmit: (prompt: string) => void;
  onClose: () => void;
}

export const QuickPromptBar: React.FC<QuickPromptBarProps> = ({
  activeApp,
  onSubmit,
  onClose,
}) => {
  const [input, setInput] = useState('');

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (input.trim()) {
        onSubmit(input.trim());
        setInput('');
      }
    } else if (e.key === 'Escape') {
      onClose();
    }
  };

  return (
    <div className="fixed top-20 left-1/2 -translate-x-1/2 w-[620px] bg-[#121316]/95 backdrop-blur-xl border border-white/10 rounded-xl shadow-2xl p-3.5 text-zinc-100 z-50 animate-in fade-in zoom-in-95 duration-100 font-sans">
      {/* 极简主输入条 */}
      <div className="flex items-center space-x-3 px-1">
        <svg
          className="w-4 h-4 text-zinc-400 shrink-0"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
          />
        </svg>

        <input
          autoFocus
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="问墨子任何事，或指令重构代码..."
          className="flex-1 bg-transparent border-none outline-none text-[13.5px] placeholder-zinc-500 text-zinc-100 font-normal tracking-wide"
        />

        <div className="flex items-center space-x-1.5 shrink-0">
          <kbd className="px-1.5 py-0.5 text-[10px] font-mono text-zinc-400 bg-zinc-800/80 border border-white/10 rounded">
            ↵
          </kbd>
          <kbd className="px-1.5 py-0.5 text-[10px] font-mono text-zinc-400 bg-zinc-800/80 border border-white/10 rounded">
            Esc
          </kbd>
        </div>
      </div>

      {/* 底部工作区互联感知指示（线性、沉稳、专业） */}
      <div className="flex items-center justify-between mt-3 pt-2 border-t border-white/5 text-[11px] text-zinc-400 px-1">
        <div className="flex items-center space-x-2">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400/90" />
          <span className="text-zinc-300 font-medium tracking-tight">
            Active: {activeApp.appName}
          </span>
          {activeApp.windowTitle && (
            <span className="text-zinc-500 truncate max-w-[280px]">
              {activeApp.windowTitle}
            </span>
          )}
        </div>

        <div className="flex items-center space-x-2 text-[10.5px] text-zinc-500 font-mono">
          <span>Context Sync</span>
          <span>•</span>
          <span>⌥ Space</span>
        </div>
      </div>
    </div>
  );
};
