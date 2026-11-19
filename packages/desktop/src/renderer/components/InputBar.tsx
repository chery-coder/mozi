import type { McpServerInfo, SkillSummary, WorkspaceEntry } from '@mozi/protocol';
import type { PolicyMode } from '@mozi/shared';
/**
 * 输入栏 — 会话底部的消息输入区（从 App.tsx 抽出）。
 *
 * 能力：
 *   - 工作区提示条：未选择项目文件夹时高亮引导（点击 + 菜单 / 此处按钮均可选择）
 *   - @ 引用：输入 `@` 弹出文件/文件夹浏览与全局搜索（workspace:listEntries），
 *     ↑↓ 选择、Enter/Tab 插入、Esc 关闭；发送时展开为绝对路径清单
 *   - 「+」菜单：选择项目文件夹 / 引用文件 / 计划模式 / 技能 / MCP 服务
 *   - 权限模式 / 发送 / 中止
 *   - 附件缩略图展示（截图标注由浏览器面板工具栏触发）
 */
import * as React from 'react';
import { buildTextWithMentions, detectMention, insertMention } from '../../shared/mentions.js';
import type { MoziApi } from '../App.js';
import { useApp } from '../i18n.js';
import { Lightbox } from './Lightbox.js';
import { PermissionMenu } from './PermissionMenu.js';
import { PlusMenu } from './PlusMenu.js';

export interface InputBarProps {
  api: MoziApi;
  sessionId: string;
  /** 当前 workspace 绝对路径。 */
  workspaceRoot?: string;
  /** 项目名（workspace 末段）。 */
  workspaceLabel?: string;
  /** 新建任务后尚未显式选择项目文件夹（提示条高亮引导）。 */
  workspaceUnset: boolean;
  /** 打开原生目录选择框并应用到本任务。 */
  onPickWorkspace: () => void;
  input: string;
  setInput: (v: string) => void;
  /** 发送（finalText 已附加 @ 引用清单）。 */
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

/** @ 弹层的条目请求（dir 浏览 / query 搜索二选一）。 */
interface MentionQuery {
  dir: string;
  query: string;
  filter: string;
}

/** 从 mention query 解析请求：含 `/` 视为目录浏览，否则全局搜索。 */
function resolveMentionQuery(query: string): MentionQuery {
  const slash = query.lastIndexOf('/');
  if (slash >= 0) {
    return { dir: query.slice(0, slash), query: '', filter: query.slice(slash + 1) };
  }
  return { dir: '', query, filter: '' };
}

/** 24 个斜杠命令清单（与 Core/Engine 对齐）。 */
const SLASH_COMMANDS: Array<{ cmd: string; desc: string; category: string }> = [
  { cmd: '/approve', desc: '处理或调整当前审批流程', category: 'workflow' },
  { cmd: '/cloud', desc: '切换/创建到云端执行', category: 'workflow' },
  { cmd: '/cloud-environment', desc: '选择管理云环境', category: 'workflow' },
  { cmd: '/compact', desc: '手动压缩上下文 Token', category: 'context' },
  { cmd: '/fast', desc: '切换快速响应模式', category: 'config' },
  { cmd: '/feedback', desc: '提交产品使用反馈', category: 'agent' },
  { cmd: '/fork', desc: '分叉创建新分支任务', category: 'workflow' },
  { cmd: '/goal', desc: '创建/管理持续推进目标', category: 'agent' },
  { cmd: '/ide-context', desc: '注入 IDE 编辑器上下文', category: 'context' },
  { cmd: '/init', desc: '初始化 AGENTS.md 约定', category: 'config' },
  { cmd: '/local', desc: '使用本地执行环境', category: 'workflow' },
  { cmd: '/mcp', desc: '查看管理 MCP 连接', category: 'config' },
  { cmd: '/memories', desc: '查看/管理持久化记忆', category: 'context' },
  { cmd: '/model', desc: '选择模型 (gpt-5.6-sol)', category: 'config' },
  { cmd: '/pet', desc: '管理状态宠物/角色', category: 'agent' },
  { cmd: '/personality', desc: '选择沟通个性 (Friendly/Pragmatic)', category: 'config' },
  { cmd: '/plan', desc: '进入/生成计划模式', category: 'workflow' },
  { cmd: '/project', desc: '查看/切换项目上下文', category: 'context' },
  { cmd: '/reasoning', desc: '调整推理深度 (low/med/high)', category: 'config' },
  { cmd: '/review', desc: '启动 Code Review 审查', category: 'git' },
  { cmd: '/side', desc: '发起侧边对话 Side-chat', category: 'workflow' },
  { cmd: '/status', desc: '查看任务与环境状态', category: 'agent' },
  { cmd: '/task', desc: '创建/管理异步子任务', category: 'workflow' },
  { cmd: '/worktree', desc: '使用/管理 Git Worktree', category: 'git' },
];

export function InputBar(props: InputBarProps): React.ReactElement {
  const { t } = useApp();
  const inputRef = React.useRef<HTMLTextAreaElement | null>(null);
  // 附件缩略图点击放大（灯箱）；null = 关闭。
  const [preview, setPreview] = React.useState<string | null>(null);
  // 光标位置（onChange/onKeyUp/select 时同步；React 受控组件不自动跟踪）。
  const caretRef = React.useRef(0);
  // 当前激活的 mention（@ 的下标 + 查询串）。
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
  // mention 类型缓存（relPath → isDir）：发送展开引用清单时标注「文件夹」。
  // 非 null 断言：本仓 renderer tsconfig 下 useRef 泛型解析为可能为 null，
  // 但 React 运行时保证 ref.current 初始化即为传入值。
  const mentionKindsRef = React.useRef<Map<string, boolean>>(new Map());
  const mentionKinds: Map<string, boolean> = mentionKindsRef.current as Map<string, boolean>;

  // textarea 随内容增高（1 行起步，最多 120px）。
  // biome-ignore lint/correctness/useExhaustiveDependencies: props.input 是内容变化的重算触发信号（高度读取自 DOM，词法上未引用），属有意依赖。
  React.useEffect(() => {
    const el = inputRef.current;
    if (!el) return undefined;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight + 2, 120)}px`;
    return undefined;
  }, [props.input]);

  // 光标变化时检测 @ mention，触发弹层（普通函数：本仓 renderer tsconfig 下
  // React.useCallback 类型解析异常，且该函数无重渲染依赖问题）。
  const syncMention = (text: string, caret: number): void => {
    const found = detectMention(text, caret);
    setMention(found);
    if (found) {
      setActiveIndex(0);
    }
  };

  // 弹层数据加载（防抖 150ms；dir 浏览 / query 搜索）。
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

  // 渲染用条目：目录浏览模式下按 filter 前缀过滤。
  const visibleEntries = React.useMemo(() => {
    if (!mention) return [];
    const { filter } = resolveMentionQuery(mention.query);
    if (!filter) return entries;
    const f = filter.toLowerCase();
    return entries.filter((e) => e.name.toLowerCase().includes(f));
  }, [entries, mention]);

  /** 插入选中的 mention 条目。 */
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
    // 受控组件需要等 React 提交后再恢复光标。
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(caret, caret);
      caretRef.current = caret;
    });
  };

  /** 在文本末尾插入 `@`（+ 菜单「引用文件」入口）。 */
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
        setSlashActiveIndex((i) => (i - 1 + visibleSlashCommands.length) % visibleSlashCommands.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const picked = visibleSlashCommands[slashActiveIndex];
        if (picked) {
          props.setInput(`${picked.cmd} `);
        }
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
    <footer className="input-bar input-dock">
      {/* 工作区提示条：新建任务未选文件夹时引导；已选择显示项目名 */}
      <div className={`workspace-chip${props.workspaceUnset ? ' warn' : ''}`}>
        {props.workspaceUnset ? (
          <>
            <span className="workspace-chip-icon" aria-hidden="true">
              ⚠️
            </span>
            <span className="workspace-chip-text">{t('chat.workspace.unset')}</span>
            <button type="button" className="workspace-chip-btn" onClick={props.onPickWorkspace}>
              {t('chat.workspace.pickNow')}
            </button>
          </>
        ) : (
          <>
            <span className="workspace-chip-icon" aria-hidden="true">
              📁
            </span>
            <span className="workspace-chip-text" title={props.workspaceRoot}>
              {props.workspaceLabel ?? t('chat.workspace.none')}
            </span>
            <button type="button" className="workspace-chip-btn" onClick={props.onPickWorkspace}>
              {t('chat.workspace.change')}
            </button>
          </>
        )}
      </div>

      {props.attachments.length > 0 ? (
        <div className="input-attachments">
          {props.attachments.map((a) => (
            <div key={a.contentId} className="attachment-thumb">
              <img
                src={`data:image/png;base64,${a.base64}`}
                alt="screenshot"
                title={t('chat.image.view')}
                onClick={() => setPreview(a.thumbnail || `data:image/png;base64,${a.base64}`)}
              />
              <button
                className="attachment-remove"
                onClick={() => props.removeAttachment(a.contentId)}
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      ) : null}
      {preview ? (
        <Lightbox src={preview} alt={t('chat.screenshot.hint')} onClose={() => setPreview(null)} />
      ) : null}

      <div className="input-box-wrapper">
        {/* @ 引用弹层：绝对定位于输入栏上方 */}
        {mention ? (
          <div className="mention-pop" role="listbox" aria-label={t('chat.mention.title')}>
            <div className="mention-pop-head">
              <span className="mention-pop-title">{t('chat.mention.title')}</span>
              <span className="mention-pop-hint">{t('chat.mention.hint')}</span>
            </div>
            {mentionLoading ? (
              <div className="mention-empty">{t('chat.mention.searching')}</div>
            ) : mentionError ? (
              <div className="mention-empty">{mentionError}</div>
            ) : visibleEntries.length === 0 ? (
              <div className="mention-empty">{t('chat.mention.empty')}</div>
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
                    <span className={`mention-icon${entry.isDir ? ' dir' : ''}`} aria-hidden="true">
                      {entry.isDir ? '📁' : '📄'}
                    </span>
                    <span className="mention-name">{entry.name}</span>
                    <span className="mention-path">{entry.path}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : isSlashOpen && visibleSlashCommands.length > 0 ? (
          <div className="mention-pop" role="listbox" aria-label="Slash Commands">
            <div className="mention-pop-head">
              <span className="mention-pop-title">
                <span className="status-dot running" style={{ width: 6, height: 6 }} />
                斜杠命令 ({visibleSlashCommands.length} / {SLASH_COMMANDS.length})
              </span>
              <span className="mention-pop-hint">
                ↑↓ 方向键选择 · Enter / Tab 确认
              </span>
            </div>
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
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className="mention-item-cmd">{item.cmd}</span>
                    <span className="mention-item-category">{item.category}</span>
                  </div>
                  <span className="mention-item-desc">{item.desc}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <textarea
          ref={inputRef}
          rows={2}
          className="input-textarea"
          placeholder="描述你的工程任务、提问代码库，或通过 @ 引用上下文..."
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

        <div className="input-footer">
          <div className="action-tools">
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

            <button
              type="button"
              className="tool-chip"
              onClick={() => insertAtMention()}
              title="引用代码文件或上下文 (@)"
            >
              @ Context
            </button>

            <button
              type="button"
              className="tool-chip"
              onClick={() => props.setInput(props.input ? `${props.input} /` : '/')}
              title="命令菜单 (/)"
            >
              / Slash
            </button>

            <PermissionMenu mode={props.policyMode} onSelect={props.onPolicyModeChange} />

            {props.planMode ? (
              <button
                type="button"
                className="tool-chip"
                style={{ color: 'var(--warning)', borderColor: 'var(--warning-border)' }}
                title={t('chat.plan.badge.desc')}
                onClick={() => props.onPlanModeChange(false)}
              >
                ● 计划模式
              </button>
            ) : null}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="kbd-badge">↵ Submit</span>

            {/* 发送 / 中止互斥展示 */}
            {props.canAbort || props.aborting ? null : (
              <button
                className="btn-send"
                onClick={() => {
                  if (props.input.trim()) send();
                }}
              >
                {t('chat.send')}
              </button>
            )}
            {props.canAbort || props.aborting ? (
              <button
                className="btn-abort"
                disabled={props.aborting || !props.canAbort}
                title={props.canAbort ? t('chat.abort') : t('chat.abort.idleHint')}
                onClick={() => props.abort()}
              >
                {props.aborting ? t('chat.abort.pending') : t('chat.abort')}
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {props.abortError ? (
        <div className="input-error">
          <span>{props.abortError}</span>
          <button
            className="input-error-close"
            onClick={props.dismissAbortError}
            aria-label="dismiss"
          >
            ✕
          </button>
        </div>
      ) : null}
    </footer>
  );
}
