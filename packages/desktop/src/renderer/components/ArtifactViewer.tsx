import React, { useState } from 'react';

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

export const ArtifactViewer: React.FC<ArtifactViewerProps> = ({ artifact, onClose, onAddComment }) => {
  const [viewMode, setViewMode] = useState<'rendered' | 'source'>('rendered');
  const [newComment, setNewComment] = useState('');
  const [selectedArea, setSelectedArea] = useState<string>('全局');
  const [copied, setCopied] = useState(false);

  if (!artifact) return null;

  const handleAddComment = () => {
    if (!newComment.trim() || !onAddComment) return;
    onAddComment(artifact.id, newComment.trim(), selectedArea);
    setNewComment('');
  };

  const handleCopyContent = () => {
    void navigator.clipboard.writeText(artifact.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="artifact-viewer-drawer">
      {/* Header */}
      <div className="side-chat-header">
        <div className="side-chat-title-group" style={{ maxWidth: 360 }}>
          <span className="side-chat-badge">
            {artifact.type}
          </span>
          <h3 style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-0)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={artifact.title}>
            {artifact.title}
          </h3>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {artifact.type === 'html' && (
            <div style={{ display: 'flex', background: 'var(--bg-3)', padding: 2, borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)' }}>
              <button
                type="button"
                onClick={() => setViewMode('rendered')}
                className={`tab ${viewMode === 'rendered' ? 'active' : ''}`}
                style={{ padding: '2px 8px', fontSize: 11 }}
              >
                预览
              </button>
              <button
                type="button"
                onClick={() => setViewMode('source')}
                className={`tab ${viewMode === 'source' ? 'active' : ''}`}
                style={{ padding: '2px 8px', fontSize: 11 }}
              >
                源码
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={handleCopyContent}
            className="btn-sm"
            style={{ fontSize: 11 }}
          >
            {copied ? '已复制 ✓' : '复制内容'}
          </button>

          <button type="button" onClick={onClose} className="activity-drawer-close">
            ✕
          </button>
        </div>
      </div>

      {/* Main Content Viewer Canvas */}
      <div style={{ flex: 1, padding: 16, overflowY: 'auto', background: 'var(--bg-1)' }}>
        {artifact.type === 'html' && viewMode === 'rendered' ? (
          <div style={{ width: '100%', height: '100%', minHeight: 340, background: '#fff', color: '#111', padding: 24, borderRadius: 'var(--radius)', border: '1px solid var(--border)', overflow: 'auto' }}>
            <div dangerouslySetInnerHTML={{ __html: artifact.content }} />
          </div>
        ) : (
          <pre style={{ padding: 16, background: 'var(--bg-3)', borderRadius: 'var(--radius)', border: '1px solid var(--border)', fontSize: 12, fontFamily: 'var(--font-mono)', color: 'var(--text-1)', overflowX: 'auto', whiteSpace: 'pre-wrap', lineHeight: 1.6 }}>
            {artifact.content}
          </pre>
        )}
      </div>

      {/* Annotation / Comment Section */}
      <div style={{ padding: 16, borderTop: '1px solid var(--border-light)', background: 'var(--bg-2)', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h4 style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-0)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <span className="status-dot running" style={{ width: 6, height: 6 }} />
            产物批注与协同评论
          </h4>
          <span style={{ fontSize: 10, color: 'var(--text-3)', fontFamily: 'var(--font-mono)' }}>生成 — 预览 — 批注 — 修改闭环</span>
        </div>

        {/* Preset Area Selectors */}
        <div style={{ display: 'flex', gap: 6 }}>
          {['全局', '页眉/标题', '正文核心', '图表/数据表'].map((area) => (
            <button
              key={area}
              type="button"
              onClick={() => setSelectedArea(area)}
              className={`settings-cat-tab ${selectedArea === area ? 'active' : ''}`}
              style={{ fontSize: 11, padding: '2px 8px' }}
            >
              {area}
            </button>
          ))}
        </div>

        {artifact.comments && artifact.comments.length > 0 && (
          <div style={{ maxHeight: 120, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
            {artifact.comments.map((c) => (
              <div key={c.id} className="activity-card" style={{ padding: '8px 12px' }}>
                <div>
                  <span className="side-chat-badge" style={{ marginRight: 6 }}>
                    [{c.lineOrArea || '全局'}]
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--text-1)' }}>{c.text}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        <div style={{ display: 'flex', gap: 8 }}>
          <input
            type="text"
            value={newComment}
            onChange={(e) => setNewComment(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleAddComment()}
            placeholder={`对产物特定区域 [${selectedArea}] 添加修改批注...`}
            className="input-field"
            style={{ flex: 1, fontSize: 12 }}
          />
          <button
            type="button"
            onClick={handleAddComment}
            className="btn-sm primary"
            style={{ padding: '6px 14px' }}
          >
            添加批注
          </button>
        </div>
      </div>
    </div>
  );
};
