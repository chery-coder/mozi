import type { McpServerInfo, SkillSummary, WorkspaceEntry } from '@mozi/protocol';
import type { PolicyMode } from '@mozi/shared';
/**
 * 输入栏 — 极简圆角输入容器，按意图展示次要动作，接入多级 PlusMenu。
 */
import * as React from 'react';
import { buildTextWithMentions, detectMention, insertMention } from '../../shared/mentions.js';
import type { MoziApi } from '../App.js';
import { useApp } from '../i18n.js';
import { AppIcon } from './AppIcon.js';
import { Lightbox } from './Lightbox.js';
import { PermissionMenu } from './PermissionMenu.js';
import { PlusMenu } from './PlusMenu.js';

export interface InputBarProps {
  api: MoziApi;
  sessionId: string;
  workspaceRoot?: string;
  workspaceLabel?: string;
  workspaceUnset: boolean;
  onPickWorkspace: () => void;
  input: string;
  setInput: (v: string) => void;
  send: (finalText: string) => void;
  aborting: boolean;
  canAbort: boolean;
  abort: () => void;
  attachments: Array<{ contentId: string; base64: string; thumbnail: string }>;
  removeAttachment: (contentId: string) => void;
  abortError: string | null;
  dismissAbortError: () => void;
  policyMode: PolicyMode;
  onPolicyModeChange: (m: PolicyMode) => void;
  planMode: boolean;
  onPlanModeChange: (v: boolean) => void;
  skills: SkillSummary[];
  selectedSkills: string[];
  onToggleSkill: (id: string) => void;
  mcpServers: McpServerInfo[];
  selectedMcp: string[];
  onToggleMcp: (id: string) => void;
}

interface MentionQuery {
  dir: string;
  query: string;
  filter: string;
}

function resolveMentionQuery(query: string): MentionQuery {
  const slash = query.lastIndexOf('/');
  if (slash >= 0) {
    return { dir: query.slice(0, slash), query: '', filter: query.slice(slash + 1) };
  }
  return { dir: '', query, filter: '' };
}

const SLASH_COMMANDS: Array<{ cmd: string }> = [
  { cmd: '/approve' },
  { cmd: '/cloud' },
  { cmd: '/compact' },
  { cmd: '/fast' },
  { cmd: '/fork' },
  { cmd: '/goal' },
  { cmd: '/init' },
  { cmd: '/local' },
  { cmd: '/mcp' },
  { cmd: '/memories' },
  { cmd: '/model' },
  { cmd: '/plan' },
  { cmd: '/project' },
  { cmd: '/reasoning' },
  { cmd: '/review' },
  { cmd: '/side' },
  { cmd: '/status' },
  { cmd: '/task' },
  { cmd: '/worktree' },
];

export function InputBar(props: InputBarProps): React.ReactElement {
  const { t } = useApp();
  const inputRef = React.useRef<HTMLTextAreaElement | null>(null);
  const [preview, setPreview] = React.useState<string | null>(null);
  const caretRef = React.useRef(0);
  const [mention, setMention] = React.useState<{ start: number; query: string } | null>(null);
  const [entries, setEntries] = React.useState<WorkspaceEntry[]>([]);
  const [mentionLoading, setMentionLoading] = React.useState(false);
  const [mentionError, setMentionError] = React.useState<string | null>(null);
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [slashActiveIndex, setSlashActiveIndex] = React.useState(0);

  const isSlashOpen = props.input.startsWith('/') && !props.input.includes(' ');
  const visibleSlashCommands = React.useMemo(() => {
    if (!isSlashOpen) return [];
    const q = props.input.toLowerCase();
    return SLASH_COMMANDS.filter((item) => item.cmd.toLowerCase().startsWith(q));
  }, [isSlashOpen, props.input]);

  React.useEffect(() => {
    setSlashActiveIndex(0);
  }, [props.input]);

  const mentionKindsRef = React.useRef<Map<string, boolean>>(new Map());
  const mentionKinds: Map<string, boolean> = mentionKindsRef.current as Map<string, boolean>;

  // biome-ignore lint/correctness/useExhaustiveDependencies: props.input 触发高度重算
  React.useEffect(() => {
    const el = inputRef.current;
    if (!el) return undefined;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight + 2, 160)}px`;
    return undefined;
  }, [props.input]);

  const syncMention = (text: string, caret: number): void => {
    const found = detectMention(text, caret);
    setMention(found);
    if (found) setActiveIndex(0);
  };

  React.useEffect(() => {
    if (!mention) {
      setEntries([]);
      setMentionError(null);
      return;
    }
    const { dir, query } = resolveMentionQuery(mention.query);
    const timer = setTimeout(() => {
      setMentionLoading(true);
      void props.api
        .invoke('workspace:listEntries', {
          sessionId: props.sessionId,
          dir,
          query: query || undefined,
        })
        .then((r) => {
          const res = r as { ok: boolean; entries?: WorkspaceEntry[]; error?: string };
          if (!res.ok) {
            setEntries([]);
            setMentionError(res.error ?? t('chat.mention.empty'));
            return;
          }
          setEntries(res.entries ?? []);
          setMentionError(null);
          setActiveIndex(0);
        })
        .catch(() => {
          setEntries([]);
          setMentionError(t('chat.mention.empty'));
        })
        .finally(() => setMentionLoading(false));
    }, 150);
    return () => clearTimeout(timer);
  }, [mention, props.sessionId, t, props.api]);

  const visibleEntries = React.useMemo(() => {
    if (!mention) return [];
    const { filter } = resolveMentionQuery(mention.query);
    if (!filter) return entries;
    const f = filter.toLowerCase();
    return entries.filter((e) => e.name.toLowerCase().includes(f));
  }, [entries, mention]);

  const applyMention = (entry: WorkspaceEntry): void => {
    if (!mention) return;
    const { text, caret } = insertMention(
      props.input,
      caretRef.current ?? 0,
      mention.start,
      entry.path,
    );
    mentionKinds.set(entry.path, entry.isDir);
    props.setInput(text);
    setMention(null);
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(caret, caret);
      caretRef.current = caret;
    });
  };

  const insertAtMention = (): void => {
    const base = props.input;
    const lead = base.length === 0 || /\s$/.test(base) ? '' : ' ';
    const text = `${base}${lead}@`;
    props.setInput(text);
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      const caret = text.length;
      el.focus();
      el.setSelectionRange(caret, caret);
      caretRef.current = caret;
      setMention({ start: caret - 1, query: '' });
    });
  };

  const send = (): void => {
    const finalText = props.workspaceRoot
      ? buildTextWithMentions(props.input, props.workspaceRoot, (rel) => mentionKinds.get(rel))
      : props.input;
    setMention(null);
    props.send(finalText);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>): void => {
    if (isSlashOpen && visibleSlashCommands.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSlashActiveIndex((i) => (i + 1) % visibleSlashCommands.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSlashActiveIndex(
          (i) => (i - 1 + visibleSlashCommands.length) % visibleSlashCommands.length,
        );
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const picked = visibleSlashCommands[slashActiveIndex];
        if (picked) props.setInput(`${picked.cmd} `);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        props.setInput('');
        return;
      }
    }

    if (mention && visibleEntries.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((i) => (i + 1) % visibleEntries.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((i) => (i - 1 + visibleEntries.length) % visibleEntries.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const picked = visibleEntries[activeIndex];
        if (picked) applyMention(picked);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setMention(null);
        return;
      }
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (props.input.trim()) send();
    }
  };

  return (
    <footer className="input-dock">
      <div className="input-dock-inner">
        {props.attachments.length > 0 ? (
          <div className="input-attachments">
            {props.attachments.map((a) => (
              <div key={a.contentId} className="attachment-thumb">
                <img
                  src={`data:image/png;base64,${a.base64}`}
                  alt="attachment"
                  onClick={() => setPreview(a.thumbnail || `data:image/png;base64,${a.base64}`)}
                />
                <button
                  type="button"
                  className="attachment-remove"
                  aria-label="移除附件"
                  onClick={() => props.removeAttachment(a.contentId)}
                >
                  <AppIcon name="x" />
                </button>
              </div>
            ))}
          </div>
        ) : null}

        {preview ? (
          <Lightbox src={preview} alt="" onClose={() => setPreview(null)} />
        ) : null}

        <div className="composer-box intent-host">
          {mention ? (
            <div className="mention-pop" role="listbox" aria-label={t('chat.mention.title')}>
              {mentionLoading ? (
                <div className="mozi-select-empty">{t('chat.mention.searching')}</div>
              ) : mentionError ? (
                <div className="mozi-select-empty">{mentionError}</div>
              ) : visibleEntries.length === 0 ? (
                <div className="mozi-select-empty">{t('chat.mention.empty')}</div>
              ) : (
                <div className="mention-list">
                  {visibleEntries.map((entry, i) => (
                    <button
                      type="button"
                      key={entry.path}
                      role="option"
                      aria-selected={i === activeIndex}
                      className={`mention-item${i === activeIndex ? ' active' : ''}`}
                      onMouseEnter={() => setActiveIndex(i)}
                      onMouseDown={(e: React.MouseEvent<HTMLButtonElement>) => {
                        e.preventDefault();
                        applyMention(entry);
                      }}
                    >
                      <AppIcon name={entry.isDir ? 'folder' : 'file'} />
                      <span className="mention-name">{entry.name}</span>
                      <span className="mention-path">{entry.path}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : isSlashOpen && visibleSlashCommands.length > 0 ? (
            <div className="mention-pop" role="listbox" aria-label="Commands">
              <div className="mention-list">
                {visibleSlashCommands.map((item, i) => (
                  <button
                    type="button"
                    key={item.cmd}
                    role="option"
                    aria-selected={i === slashActiveIndex}
                    className={`mention-item${i === slashActiveIndex ? ' active' : ''}`}
                    onMouseEnter={() => setSlashActiveIndex(i)}
                    onMouseDown={(e: React.MouseEvent<HTMLButtonElement>) => {
                      e.preventDefault();
                      props.setInput(`${item.cmd} `);
                    }}
                  >
                    <AppIcon name="command" />
                    <span className="mention-name">{item.cmd}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <textarea
            ref={inputRef}
            rows={2}
            className="input-textarea"
            placeholder={t('chat.input.placeholder')}
            value={props.input}
            onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => {
              caretRef.current = e.target.selectionStart ?? e.target.value.length;
              props.setInput(e.target.value);
              syncMention(e.target.value, caretRef.current);
            }}
            onKeyUp={(e: React.KeyboardEvent<HTMLTextAreaElement>) => {
              if (
                e.key === 'ArrowLeft' ||
                e.key === 'ArrowRight' ||
                e.key === 'Home' ||
                e.key === 'End'
              ) {
                caretRef.current = e.currentTarget.selectionStart ?? 0;
                syncMention(e.currentTarget.value, caretRef.current);
              }
            }}
            onKeyDown={onKeyDown}
            onBlur={() => {
              setTimeout(() => setMention(null), 120);
            }}
          />

          <div className="composer-footer">
            <div className="composer-tools">
              <PlusMenu
                workspaceLabel={props.workspaceLabel}
                planMode={props.planMode}
                onTogglePlan={() => props.onPlanModeChange(!props.planMode)}
                onPickWorkspace={props.onPickWorkspace}
                onInsertMention={insertAtMention}
                skills={props.skills}
                selectedSkills={props.selectedSkills}
                onToggleSkill={props.onToggleSkill}
                mcpServers={props.mcpServers}
                selectedMcp={props.selectedMcp}
                onToggleMcp={props.onToggleMcp}
              />

              <PermissionMenu mode={props.policyMode} onSelect={props.onPolicyModeChange} />

              {props.planMode ? (
                <button
                  type="button"
                  className="composer-pill active"
                  onClick={() => props.onPlanModeChange(false)}
                >
                  <AppIcon name="layer" />
                  <span>{t('chat.plus.plan')}</span>
                </button>
              ) : null}

              <div className={`intent-actions${props.input.length > 0 ? ' is-visible' : ''}`}>
                <button
                  type="button"
                  className="composer-pill"
                  onClick={() => insertAtMention()}
                >
                  <AppIcon name="paperclip" />
                  <span>@</span>
                </button>
                <button
                  type="button"
                  className="composer-pill"
                  onClick={() => props.setInput(props.input ? `${props.input} /` : '/')}
                >
                  <AppIcon name="command" />
                  <span>/</span>
                </button>
              </div>
            </div>

            <div>
              {props.canAbort || props.aborting ? (
                <button
                  type="button"
                  className="btn-abort-circle"
                  disabled={props.aborting || !props.canAbort}
                  aria-label={t('chat.abort')}
                  onClick={() => props.abort()}
                >
                  <AppIcon name="stop" />
                </button>
              ) : (
                <button
                  type="button"
                  className="btn-send-circle"
                  disabled={!props.input.trim()}
                  aria-label={t('chat.send')}
                  onClick={() => {
                    if (props.input.trim()) send();
                  }}
                >
                  <AppIcon name="send" />
                </button>
              )}
            </div>
          </div>
        </div>

        {props.abortError ? (
          <div className="input-error">
            <span>{props.abortError}</span>
            <button
              type="button"
              className="btn-icon"
              onClick={props.dismissAbortError}
              aria-label="关闭"
            >
              <AppIcon name="x" />
            </button>
          </div>
        ) : null}
      </div>
    </footer>
  );
}
