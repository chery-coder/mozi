import React, { useState } from 'react';
import type { CanvasDocument } from '@mozi/shared';

interface CanvasLayoutProps {
  document: CanvasDocument;
  onUpdateContent: (content: string, description: string) => void;
  children: React.ReactNode;
}

export const CanvasLayout: React.FC<CanvasLayoutProps> = ({
  document,
  onUpdateContent,
  children,
}) => {
  const [selectedText, setSelectedText] = useState('');
  const [versionIdx, setVersionIdx] = useState(document.history.length - 1);

  const currentContent = document.history[versionIdx]?.content ?? document.content;

  const handleSelectionAction = (action: 'refactor' | 'add_types' | 'explain') => {
    if (!selectedText) return;
    if (action === 'refactor') {
      const refactored = currentContent.replace(
        selectedText,
        `// Refactored\n${selectedText}\n`
      );
      onUpdateContent(refactored, 'In-line Refactor');
    } else if (action === 'add_types') {
      const typed = currentContent.replace(
        selectedText,
        `// Typed\n${selectedText}: unknown\n`
      );
      onUpdateContent(typed, 'Add Type Annotation');
    }
    setSelectedText('');
  };

  return (
    <div className="flex w-full h-full overflow-hidden bg-[#0d0e11] text-zinc-200 font-sans">
      {/* 左侧对话流与工程日志 */}
      <div className="w-1/2 h-full border-r border-white/5 flex flex-col overflow-hidden bg-[#0a0b0d]">
        {children}
      </div>

      {/* 右侧 Monaco 独立代码画板 */}
      <div className="w-1/2 h-full flex flex-col bg-[#101114]">
        {/* 画板顶部控制栏与版本滑块 */}
        <div className="flex items-center justify-between px-3.5 py-2 bg-[#141519] border-b border-white/5 text-xs">
          <div className="flex items-center space-x-2">
            <span className="font-semibold text-zinc-100 tracking-tight">Canvas</span>
            <span className="text-[11px] font-mono text-zinc-500">
              v{document.version} • {document.language}
            </span>
          </div>

          {/* 时间胶囊版本无损回退 */}
          <div className="flex items-center space-x-2 text-[11px]">
            <span className="text-zinc-500 font-mono">History:</span>
            <input
              type="range"
              min={0}
              max={Math.max(0, document.history.length - 1)}
              value={versionIdx}
              onChange={(e) => setVersionIdx(parseInt(e.target.value, 10))}
              className="w-24 h-1 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-zinc-200"
            />
            <span className="text-zinc-300 font-mono text-[10px] bg-zinc-800/80 px-1.5 py-0.5 rounded border border-white/5">
              rev.{document.history[versionIdx]?.version ?? 1}
            </span>
          </div>
        </div>

        {/* 选区内联快捷操作条 */}
        {selectedText && (
          <div className="flex items-center justify-between bg-zinc-900/90 px-3 py-1.5 border-b border-white/10 text-xs">
            <div className="flex items-center space-x-2">
              <span className="text-[11px] text-zinc-400 font-mono">Selection:</span>
              <button
                onClick={() => handleSelectionAction('refactor')}
                className="px-2 py-0.5 bg-zinc-100 text-zinc-950 font-medium hover:bg-white rounded text-[11px] transition-colors"
              >
                Refactor
              </button>
              <button
                onClick={() => handleSelectionAction('add_types')}
                className="px-2 py-0.5 bg-zinc-800 text-zinc-300 hover:bg-zinc-700 border border-white/10 rounded text-[11px] transition-colors"
              >
                Add Types
              </button>
            </div>
            <button
              onClick={() => setSelectedText('')}
              className="text-zinc-500 hover:text-zinc-300 text-[11px]"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* 代码画板编辑器区域 */}
        <div className="flex-1 p-3.5 font-mono text-[13px] overflow-auto">
          <textarea
            value={currentContent}
            onChange={(e) => onUpdateContent(e.target.value, 'Direct edit')}
            onSelect={(e: any) => {
              const sel = e.target.value.substring(e.target.selectionStart, e.target.selectionEnd);
              if (sel && sel.trim().length > 3) setSelectedText(sel);
            }}
            className="w-full h-full bg-transparent resize-none outline-none text-zinc-300 leading-relaxed font-mono"
            spellCheck={false}
          />
        </div>
      </div>
    </div>
  );
};
