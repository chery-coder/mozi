import * as React from 'react';
import { useApp } from '../i18n.js';
import { AppIcon } from './AppIcon.js';

export interface SkillInfo {
  id: string;
  name: string;
  description: string;
  triggers: string[];
  category: 'builtin' | 'custom' | 'imported';
  enabled: boolean;
  source?: string;
  version?: string;
  icon?: string;
}

export interface SkillPanelProps {
  skills: SkillInfo[];
  onToggle: (skillId: string) => void;
  onImport: (filePath: string) => void;
  onImportJson: (json: string) => void;
  onDelete: (skillId: string) => void;
}

export function SkillPanel(props: SkillPanelProps): React.ReactElement {
  const { t } = useApp();
  const [filter, setFilter] = React.useState<SkillInfo['category'] | 'all'>('all');
  const [showImport, setShowImport] = React.useState(false);
  const [importJson, setImportJson] = React.useState('');
  const [importPath, setImportPath] = React.useState('');
  const [importError, setImportError] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState('');

  const catLabels: Record<SkillInfo['category'], string> = {
    builtin: t('skills.category.builtin'),
    custom: t('skills.category.custom'),
    imported: t('skills.category.imported'),
  };

  const filtered = props.skills.filter((s) => {
    if (filter !== 'all' && s.category !== filter) return false;
    if (search && !s.name.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const handleImport = (): void => {
    if (importPath.trim()) {
      props.onImport(importPath.trim());
      setImportPath('');
      setShowImport(false);
      setImportError(null);
      return;
    }
    try {
      JSON.parse(importJson);
      props.onImportJson(importJson);
      setImportJson('');
      setShowImport(false);
      setImportError(null);
    } catch {
      setImportError(t('skills.import.error'));
    }
  };

  return (
    <div className="page-scroll">
      <div className="page-inner">
        <div className="page-head">
          <h1 className="page-title">{t('skills.title')}</h1>
          <button
            type="button"
            className="btn-primary"
            onClick={() => setShowImport(!showImport)}
          >
            <AppIcon name={showImport ? 'x' : 'plus'} />
            <span>{showImport ? t('skills.import.cancel') : t('skills.import')}</span>
          </button>
        </div>

        {showImport ? (
          <div className="form-stack">
            <input
              className="input-field"
              placeholder={t('skills.import.pathPlaceholder')}
              value={importPath}
              onChange={(e) => setImportPath(e.target.value)}
            />
            <textarea
              className="input-field"
              rows={5}
              placeholder='{"name": "my-skill"}'
              value={importJson}
              onChange={(e) => setImportJson(e.target.value)}
            />
            {importError ? <div className="form-error">{importError}</div> : null}
            <div className="form-actions">
              <button type="button" className="btn-sm" onClick={() => setShowImport(false)}>
                {t('skills.import.cancel')}
              </button>
              <button type="button" className="btn-primary" onClick={handleImport}>
                {t('skills.import.confirm')}
              </button>
            </div>
          </div>
        ) : null}

        <div className="toolbar-row">
          <div className="search-wrap">
            <AppIcon name="search" />
            <input
              className="input-field"
              placeholder={t('skills.search')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="segmented-group">
            {(['all', 'builtin', 'custom', 'imported'] as const).map((cat) => (
              <button
                type="button"
                key={cat}
                className={`segmented-btn${filter === cat ? ' active' : ''}`}
                onClick={() => setFilter(cat)}
              >
                {cat === 'all' ? t('skills.filter.all') : catLabels[cat]}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="empty-state">
            <AppIcon name="magic" />
            <div className="empty-state-title">
              {search || filter !== 'all' ? t('skills.empty.noMatch') : t('skills.empty.title')}
            </div>
          </div>
        ) : (
          <div className="flat-list">
            {filtered.map((skill) => (
              <div
                key={skill.id}
                className={`flat-row intent-host${skill.enabled ? '' : ' disabled'}`}
              >
                <div className="flat-row-main">
                  <AppIcon name="magic" />
                  <div className="flat-row-text">
                    <div className="flat-row-title">{skill.name}</div>
                    <div className="flat-row-meta">
                      <span>{catLabels[skill.category]}</span>
                    </div>
                  </div>
                </div>

                {skill.category === 'custom' || skill.category === 'imported' ? (
                  <div className="intent-actions">
                    <button
                      type="button"
                      className="btn-icon"
                      aria-label="删除"
                      onClick={() => props.onDelete(skill.id)}
                    >
                      <AppIcon name="trash" />
                    </button>
                  </div>
                ) : null}

                <label className="ui-switch">
                  <input
                    type="checkbox"
                    checked={skill.enabled}
                    onChange={() => props.onToggle(skill.id)}
                  />
                  <span className="ui-switch-track" />
                </label>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
