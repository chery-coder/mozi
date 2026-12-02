/**
 * TUI 富终端渲染器（Phase 5）：
 *   1. renderUnifiedDiff：ANSI 高亮统一 Diff 渲染与增删行数统计；
 *   2. SubAgentTreeRenderer：实时维护并渲染并发子智能体执行树；
 *   3. completeSlashCommand：交互式斜杠命令前缀补全。
 */
import type { AgentEvent } from '@mozi/shared';

const ANSI = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  cyan: '\x1b[36m',
  gray: '\x1b[90m',
  yellow: '\x1b[33m',
};

export interface DiffRenderOptions {
  colors?: boolean;
  maxLines?: number;
}

export function renderUnifiedDiff(diffText: string, opts: DiffRenderOptions = {}): string {
  const useColor = opts.colors ?? false;
  const maxLines = opts.maxLines ?? 200;
  const lines = diffText.split(/\r?\n/);
  let added = 0;
  let removed = 0;
  const rendered: string[] = [];

  for (const line of lines) {
    if (line.startsWith('+') && !line.startsWith('+++')) added++;
    else if (line.startsWith('-') && !line.startsWith('---')) removed++;
  }

  const paint = (text: string, code: string): string =>
    useColor ? `${code}${text}${ANSI.reset}` : text;

  rendered.push(paint(`Diff Summary: +${added} / -${removed} lines`, ANSI.cyan));
  const slice = lines.slice(0, maxLines);
  for (const line of slice) {
    if (line.startsWith('@@')) {
      rendered.push(paint(line, ANSI.cyan));
    } else if (line.startsWith('+') && !line.startsWith('+++')) {
      rendered.push(paint(line, ANSI.green));
    } else if (line.startsWith('-') && !line.startsWith('---')) {
      rendered.push(paint(line, ANSI.red));
    } else if (line.startsWith('diff --git') || line.startsWith('---') || line.startsWith('+++')) {
      rendered.push(paint(line, ANSI.yellow));
    } else {
      rendered.push(paint(line, ANSI.gray));
    }
  }
  if (lines.length > maxLines) {
    rendered.push(paint(`... (${lines.length - maxLines} more lines truncated)`, ANSI.gray));
  }
  return rendered.join('\n');
}

export interface SubAgentNodeState {
  id: string;
  agentType: string;
  prompt: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  step?: number;
  maxSteps?: number;
  currentTool?: string;
  tokens?: number;
  durationMs?: number;
  error?: string;
}

export class SubAgentTreeRenderer {
  private readonly nodes = new Map<string, SubAgentNodeState>();

  public apply(ev: AgentEvent): void {
    switch (ev.type) {
      case 'subagent.started':
        this.nodes.set(ev.subSessionId, {
          id: ev.subSessionId,
          agentType: ev.agentType,
          prompt: ev.prompt,
          status: 'running',
        });
        break;
      case 'subagent.queued': {
        const existing = this.nodes.get(ev.subSessionId);
        this.nodes.set(ev.subSessionId, {
          id: ev.subSessionId,
          agentType: existing?.agentType ?? 'worker',
          prompt: existing?.prompt ?? '',
          status: 'queued',
        });
        break;
      }
      case 'subagent.progress': {
        const cur = this.nodes.get(ev.subSessionId);
        if (cur) {
          cur.status = 'running';
          cur.step = ev.step;
          cur.maxSteps = ev.maxSteps;
          cur.currentTool = ev.currentTool;
        }
        break;
      }
      case 'subagent.completed': {
        const cur = this.nodes.get(ev.subSessionId);
        if (cur) {
          cur.status = 'completed';
          cur.step = ev.steps;
          cur.tokens = ev.usage.totalTokens;
          cur.durationMs = ev.durationMs;
        }
        break;
      }
      case 'subagent.failed': {
        const cur = this.nodes.get(ev.subSessionId);
        if (cur) {
          cur.status = 'failed';
          cur.error = ev.error.message;
        }
        break;
      }
      default:
        break;
    }
  }

  public snapshot(): SubAgentNodeState[] {
    return [...this.nodes.values()];
  }

  public render(rootLabel = 'Mozi Main Session'): string {
    const list = this.snapshot();
    if (list.length === 0) return `${rootLabel} (no active sub-agents)`;
    const out: string[] = [rootLabel];
    list.forEach((n, idx) => {
      const branch = idx === list.length - 1 ? '└─' : '├─';
      const icon =
        n.status === 'completed'
          ? '✔'
          : n.status === 'failed'
            ? '✗'
            : n.status === 'queued'
              ? '○'
              : '◐';
      const detail =
        n.status === 'completed'
          ? `${n.step ?? 0} step(s) · ${n.tokens ?? 0} tok`
          : n.status === 'failed'
            ? n.error ?? 'failed'
            : n.currentTool
              ? `step ${n.step ?? 0}${n.maxSteps ? `/${n.maxSteps}` : ''} · ${n.currentTool}`
              : n.status;
      const shortId = n.id.split('/').pop() || n.id;
      out.push(`${branch} ${icon} [${n.agentType}] ${shortId} — ${detail}`);
    });
    return out.join('\n');
  }
}

export interface SlashCompletionCandidate {
  command: string;
  description: string;
}

const DEFAULT_SLASH_LIST: SlashCompletionCandidate[] = [
  { command: '/approve', description: '切换审批策略' },
  { command: '/compact', description: '压缩会话上下文' },
  { command: '/fork', description: '分叉当前会话' },
  { command: '/goal', description: '设定持续目标' },
  { command: '/mcp', description: '管理 MCP 服务' },
  { command: '/model', description: '切换当前模型' },
  { command: '/plan', description: '生成分步计划' },
  { command: '/race', description: 'Worktree 投机竞速' },
  { command: '/review', description: '审查当前改动' },
  { command: '/skills', description: '列出已加载技能与规则' },
  { command: '/status', description: '查看运行状态' },
  { command: '/undo', description: '撤销最近文件修改' },
  { command: '/verify', description: '运行测试并自愈修复' },
  { command: '/workflow', description: '列出或执行 DAG 工作流' },
  { command: '/worktree', description: '管理 Git Worktree' },
];

export function completeSlashCommand(
  input: string,
  commands: SlashCompletionCandidate[] = DEFAULT_SLASH_LIST,
): SlashCompletionCandidate[] {
  const trimmed = input.trim().toLowerCase();
  if (!trimmed.startsWith('/')) return [];
  return commands.filter((c) => c.command.toLowerCase().startsWith(trimmed));
}
