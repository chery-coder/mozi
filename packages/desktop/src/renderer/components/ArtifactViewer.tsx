import * as React from 'react';
import { AppIcon } from './AppIcon.js';

export interface ArtifactData {
  id: string;
  title: string;
  type: 'document' | 'pdf' | 'spreadsheet' | 'presentation' | 'html' | 'code';
  content: string;
  filePath?: string;
  comments?: Array<{ id: string; text: string; lineOrArea?: string; time?: string }>;
}

export interface ArtifactViewerProps {
  artifact: ArtifactData | null;
  onClose: () => void;
  onAddComment?: (artifactId: string, comment: string, area?: string) => void;
}

export const ArtifactViewer: React.FC<ArtifactViewerProps> = ({
  artifact,
  onClose,
  onAddComment,
}) => {
  const [viewMode, setViewMode] = React.useState<'rendered' | 'source'>('rendered');
  const [newComment, setNewComment] = React.useState('');
  const [copied, setCopied] = React.useState(false);

  if (!artifact) return null;

  const handleAddComment = (): void => {
    if (!newComment.trim() || !onAddComment) return;
    onAddComment(artifact.id, newComment.trim());
    setNewComment('');
  };

  const handleCopyContent = (): void => {
    void navigator.clipboard.writeText(artifact.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="side-drawer wide">
      <div className="drawer-head">
        <h2 className="drawer-title" title={artifact.title}>
          {artifact.title}
        </h2>
        <div className="input-row-group">
          {artifact.type === 'html' ? (
            <div className="segmented-group">
              <button
                type="button"
                className={`segmented-btn${viewMode === 'rendered' ? ' active' : ''}`}
                onClick={() => setViewMode('rendered')}
              >
                预览
              </button>
              <button
                type="button"
                className={`segmented-btn${viewMode === 'source' ? ' active' : ''}`}
                onClick={() => setViewMode('source')}
              >
                源码
              </button>
            </div>
          ) : null}
          <button
            type="button"
            className="btn-icon"
            aria-label="复制"
            onClick={handleCopyContent}
          >
            <AppIcon name={copied ? 'check' : 'copy'} />
          </button>
          <button type="button" className="btn-icon" aria-label="关闭" onClick={onClose}>
            <AppIcon name="x" />
          </button>
        </div>
      </div>

      <div className="drawer-body">
        {artifact.type === 'html' && viewMode === 'rendered' ? (
          <div className="flat-tile">
            {/* biome-ignore lint/security/noDangerouslySetInnerHtml: 受控 HTML 产物预览 */}
            <div dangerouslySetInnerHTML={{ __html: artifact.content }} />
          </div>
        ) : (
          <div className="code-block">
            <pre>
              <code>{artifact.content}</code>
            </pre>
          </div>
        )}

        {artifact.comments && artifact.comments.length > 0 ? (
          <div className="flat-list">
            {artifact.comments.map((c) => (
              <div key={c.id} className="flat-row">
                <span className="flat-row-title">{c.text}</span>
              </div>
            ))}
          </div>
        ) : null}
      </div>

      <div className="drawer-footer">
        <input
          type="text"
          value={newComment}
          onChange={(e) => setNewComment(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleAddComment()}
          placeholder="添加批注"
          className="input-field"
        />
        <button type="button" className="btn-primary" onClick={handleAddComment}>
          添加
        </button>
      </div>
    </div>
  );
};
