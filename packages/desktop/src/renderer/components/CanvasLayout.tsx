import React, { useEffect, useState } from 'react';
import type { CanvasDocument } from '@mozi/shared';

interface CanvasLayoutProps {
  document: CanvasDocument;
  onUpdateContent: (content: string, description: string) => void;
  onAiAction?: (action: 'refactor' | 'add_types' | 'explain', selectedText: string) => void;
  onClose?: () => void;
  children: React.ReactNode;
}

export const CanvasLayout: React.FC<CanvasLayoutProps> = ({
  document,
  onUpdateContent,
  onAiAction,
  onClose,
  children,
}) => {
  const [selectedText, setSelectedText] = useState('');
  const [versionIdx, setVersionIdx] = useState(Math.max(0, document.history.length - 1));
  const [draft, setDraft] = useState(document.content);

  useEffect(() => {
    const latestIdx = Math.max(0, document.history.length - 1);
    setVersionIdx(latestIdx);
    setDraft(document.content);
  }, [document.version, document.content, document.history.length]);

  const viewingEntry = document.history[versionIdx];
  const isViewingHistory = versionIdx < document.history.length - 1;
  const displayedContent = isViewingHistory ? (viewingEntry?.content ?? document.content) : draft;

  const handleSelectionAction = (action: 'refactor' | 'add_types' | 'explain') => {
    if (!selectedText.trim()) return;
    if (onAiAction) {
      onAiAction(action, selectedText);
    }
    setSelectedText('');
  };

  return (
    <div className="canvas-split">
      <div className="canvas-left">{children}</div>

      <section className="canvas-pane" aria-label="Canvas 编辑器">
        <div className="canvas-header">
          <div className="canvas-title-group">
            <span className="canvas-title">{document.title || 'Canvas'}</span>
            <span className="canvas-meta">
              v{document.version} · {document.language}
            </span>
          </div>

          <div className="canvas-controls">
            <input
              type="range"
              aria-label="Canvas version history"
              min={0}
              max={Math.max(0, document.history.length - 1)}
              value={versionIdx}
              onChange={(e) => setVersionIdx(parseInt(e.target.value, 10))}
              className="canvas-slider"
            />
            <span className="canvas-rev">rev.{viewingEntry?.version ?? document.version}</span>
            {isViewingHistory && viewingEntry ? (
              <button
                type="button"
                onClick={() => onUpdateContent(viewingEntry.content, `Revert to v${viewingEntry.version}`)}
                className="btn-primary"
              >
                恢复此版本
              </button>
            ) : null}
            {onClose ? (
              <button type="button" onClick={onClose} className="btn-secondary">
                关闭
              </button>
            ) : null}
          </div>
        </div>

        {selectedText.trim() ? (
          <div className="canvas-selection-bar">
            <div className="canvas-selection-actions">
              <button
                type="button"
                onClick={() => handleSelectionAction('refactor')}
                className="btn-primary"
              >
                AI 重构
              </button>
              <button
                type="button"
                onClick={() => handleSelectionAction('add_types')}
                className="btn-secondary"
              >
                补充类型
              </button>
              <button
                type="button"
                onClick={() => handleSelectionAction('explain')}
                className="btn-secondary"
              >
                解释代码
              </button>
            </div>
            <button
              type="button"
              onClick={() => setSelectedText('')}
              className="btn-secondary"
            >
              取消
            </button>
          </div>
        ) : null}

        <textarea
          value={displayedContent}
          readOnly={isViewingHistory}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => {
            if (!isViewingHistory && draft !== document.content) {
              onUpdateContent(draft, 'Manual Canvas Edit');
            }
          }}
          onSelect={(e: { currentTarget: HTMLTextAreaElement }) => {
            const el = e.currentTarget;
            const sel = el.value.slice(el.selectionStart, el.selectionEnd);
            setSelectedText(sel);
          }}
          spellCheck={false}
          className="canvas-editor"
        />
      </section>
    </div>
  );
};
