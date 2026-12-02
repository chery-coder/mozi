/**
 * Slash Commands: 官方完整 24 项斜杠命令处理器与元数据注册中心
 */

export interface SlashCommandDefinition {
  command: string;
  description: string;
  usage?: string;
  category: 'workflow' | 'context' | 'config' | 'git' | 'agent';
}

export const SLASH_COMMANDS: SlashCommandDefinition[] = [
  { command: '/approve', description: '处理或调整当前审批流程与策略', category: 'workflow' },
  { command: '/cloud', description: '将适用任务切换或创建到云端环境执行', category: 'workflow' },
  { command: '/cloud-environment', description: '选择或管理云环境选项与凭据', category: 'workflow' },
  { command: '/compact', description: '手动压缩较长会话上下文，降低 Token 占用', category: 'context' },
  { command: '/fast', description: '切换快速响应/极速推理模式', category: 'config' },
  { command: '/feedback', description: '提交产品使用反馈与日志信息', category: 'agent' },
  { command: '/fork', description: '从当前会话或特定节点分叉创建新分支任务', category: 'workflow' },
  { command: '/goal', description: '创建、管理或更新长时间持续推进的目标', usage: '/goal <目标描述>', category: 'agent' },
  { command: '/ide-context', description: '显式注入当前 IDE 编辑器或选择的代码片段上下文', category: 'context' },
  { command: '/init', description: '初始化项目级 AGENTS.md 约定或 Agent 配置文件', category: 'config' },
  { command: '/local', description: '使用本地执行环境运行当前任务', category: 'workflow' },
  { command: '/mcp', description: '查看、管理或重载 MCP 服务器连接', category: 'config' },
  { command: '/memories', description: '查看、管理或清除 Agent 的持久化记忆', category: 'context' },
  { command: '/model', description: '快速选择模型 (如 gpt-5.6-sol, GPT-6 Astra 等)', usage: '/model <模型名称>', category: 'config' },
  { command: '/pet', description: '管理与切换桌面状态宠物/角色表示', usage: '/pet <on|off|type>', category: 'agent' },
  { command: '/personality', description: '选择沟通个性 (Friendly | Pragmatic | None)', usage: '/personality <friendly|pragmatic|none>', category: 'config' },
  { command: '/plan', description: '进入计划模式或生成任务分步执行计划', category: 'workflow' },
  { command: '/project', description: '查看或切换当前绑定的项目上下文与设置', category: 'context' },
  { command: '/reasoning', description: '调整推理深度与思维强度 (low | medium | high)', usage: '/reasoning <low|medium|high>', category: 'config' },
  { command: '/review', description: '对当前代码变更、未提交修改或分支启动 Review 审查', category: 'git' },
  { command: '/side', description: '发起侧边对话 (Side-chat)，在不打断主任务情况下探讨', usage: '/side <提问内容>', category: 'workflow' },
  { command: '/status', description: '查看当前任务、模型、沙箱环境及权限状态', category: 'agent' },
  { command: '/task', description: '创建或管理独立的异步子任务', category: 'workflow' },
  { command: '/worktree', description: '使用或管理 Git Worktree 隔离工作树环境', category: 'git' },
  { command: '/verify', description: '运行受影响单元测试并在失败时启动自愈修复闭环', usage: '/verify [test-command]', category: 'workflow' },
  { command: '/skills', description: '列出当前工作区与全局已加载的技能及联邦规则', category: 'context' },
  { command: '/workflow', description: '列出或执行 .mozi/workflows 中的 DAG 工作流', usage: '/workflow [list|run <id>]', category: 'workflow' },
  { command: '/race', description: '启动隔离 Worktree 多方案投机并行竞速', usage: '/race <问题描述>', category: 'workflow' },
];

export interface SlashCommandResult {
  handled: boolean;
  replyText?: string;
  action?: {
    type: string;
    payload?: Record<string, unknown>;
  };
}

export function handleSlashCommand(input: string): SlashCommandResult {
  const trimmed = input.trim();
  if (!trimmed.startsWith('/')) {
    return { handled: false };
  }

  const parts = trimmed.slice(1).split(/\s+/);
  const cmd = parts[0]?.toLowerCase();
  const args = parts.slice(1).join(' ');

  switch (cmd) {
    case 'side':
      return {
        handled: true,
        replyText: `[系统] 已开启侧边对话: "${args || '新侧边聊天'}"`,
        action: { type: 'OPEN_SIDE_CHAT', payload: { prompt: args } },
      };
    case 'goal':
      return {
        handled: true,
        replyText: `[系统] 已为当前会话设置持续目标: "${args || '全景持续推进目标'}"`,
        action: { type: 'SET_GOAL', payload: { goal: args } },
      };
    case 'personality':
      return {
        handled: true,
        replyText: `[系统] 已设置沟通个性为: ${args || 'Pragmatic'}`,
        action: { type: 'SET_PERSONALITY', payload: { personality: args } },
      };
    case 'reasoning':
      return {
        handled: true,
        replyText: `[系统] 已调整推理强度为: ${args || 'high'}`,
        action: { type: 'SET_REASONING', payload: { level: args } },
      };
    case 'model':
      return {
        handled: true,
        replyText: `[系统] 已切换默认模型为: ${args || 'gpt-5.6-sol'}`,
        action: { type: 'SET_MODEL', payload: { model: args } },
      };
    case 'compact':
      return {
        handled: true,
        replyText: '[系统] 上下文压缩完成。',
        action: { type: 'COMPACT_CONTEXT' },
      };
    case 'review':
      return {
        handled: true,
        replyText: '[系统] 正在准备对当前工作树改动发起 Code Review...',
        action: { type: 'START_REVIEW', payload: { target: args } },
      };
    case 'worktree':
      return {
        handled: true,
        replyText: `[系统] 正在创建/切换到 Git Worktree: ${args || 'auto-worktree'}`,
        action: { type: 'MANAGE_WORKTREE', payload: { name: args } },
      };
    case 'pet':
      return {
        handled: true,
        replyText: `[系统] 状态角色设置: ${args || 'enabled'}`,
        action: { type: 'TOGGLE_PET', payload: { option: args } },
      };
    case 'verify':
      return {
        handled: true,
        replyText: `[系统] 正在启动测试验证与自愈闭环${args ? ` (${args})` : ''}...`,
        action: { type: 'RUN_VERIFY', payload: { testCommand: args || undefined } },
      };
    case 'skills':
      return {
        handled: true,
        replyText: '[系统] 正在列出当前已加载的技能与路径规则...',
        action: { type: 'LIST_SKILLS', payload: { filter: args || undefined } },
      };
    case 'workflow':
      return {
        handled: true,
        replyText: `[系统] 工作流命令: ${args || 'list'}`,
        action: { type: 'RUN_WORKFLOW', payload: { args } },
      };
    case 'race':
      return {
        handled: true,
        replyText: `[系统] 准备启动 Worktree 投机竞速: ${args || '当前任务'}`,
        action: { type: 'RUN_RACE', payload: { prompt: args } },
      };
    default:
      return {
        handled: true,
        replyText: `[系统] 已执行命令 /${cmd} ${args}`,
        action: { type: 'EXECUTE_SLASH', payload: { command: cmd, args } },
      };
  }
}

export interface SlashRuntimeContext {
  sessionId: string;
  workspaceRoot: string;
  getStatus?: () => { model: string; policyMode: string; sessionId: string; skillsCount?: number };
  setModel?: (model: string) => void;
  setPolicyMode?: (mode: string) => void;
  listSkills?: () => Array<{ id: string; name: string; scope: string; triggers: string[] }>;
  listWorkflows?: () => Array<{ id: string; name: string; stageCount: number }>;
  runWorkflow?: (workflowId: string) => Promise<{ status: string; summary: string }>;
  runVerify?: (testCommand?: string) => Promise<{ passed: boolean; attempts: number; summary: string }>;
  compactSession?: () => Promise<{ removedTurns: number; savedTokens: number }>;
  forkSession?: (title?: string) => Promise<{ newSessionId: string }>;
}

/**
 * 带运行时执行器的真实斜杠命令调度：把元数据指令落到实际会话/技能/工作流/验证操作上。
 */
export async function executeSlashCommand(
  input: string,
  runtime: SlashRuntimeContext,
): Promise<SlashCommandResult> {
  const base = handleSlashCommand(input);
  if (!base.handled || !base.action) return base;

  const trimmed = input.trim();
  const parts = trimmed.slice(1).split(/\s+/);
  const cmd = parts[0]?.toLowerCase() ?? '';
  const args = parts.slice(1).join(' ').trim();

  switch (cmd) {
    case 'status': {
      if (runtime.getStatus) {
        const s = runtime.getStatus();
        return {
          handled: true,
          replyText: `[状态] 会话=${s.sessionId} | 模型=${s.model} | 策略=${s.policyMode}${typeof s.skillsCount === 'number' ? ` | 技能=${s.skillsCount}` : ''}`,
          action: base.action,
        };
      }
      return base;
    }
    case 'model': {
      if (args && runtime.setModel) {
        runtime.setModel(args);
        return { handled: true, replyText: `[系统] 已切换会话模型为: ${args}`, action: base.action };
      }
      return base;
    }
    case 'approve': {
      if (args && runtime.setPolicyMode) {
        runtime.setPolicyMode(args);
        return { handled: true, replyText: `[系统] 已切换审批策略为: ${args}`, action: base.action };
      }
      return base;
    }
    case 'skills': {
      if (runtime.listSkills) {
        const skills = runtime.listSkills();
        const text =
          skills.length === 0
            ? '[技能] 当前工作区与全局暂无自定义技能（可在 .mozi/skills/<id>/SKILL.md 添加）。'
            : `[技能] 共加载 ${skills.length} 项：\n${skills.map((s) => `- ${s.id} (${s.scope}): ${s.name} [${s.triggers.join(', ')}]`).join('\n')}`;
        return { handled: true, replyText: text, action: base.action };
      }
      return base;
    }
    case 'workflow': {
      const subParts = args.split(/\s+/).filter(Boolean);
      const sub = subParts[0]?.toLowerCase() || 'list';
      if (sub === 'list' && runtime.listWorkflows) {
        const list = runtime.listWorkflows();
        const text =
          list.length === 0
            ? '[工作流] .mozi/workflows 下暂无工作流定义。'
            : `[工作流] 共发现 ${list.length} 个：\n${list.map((w) => `- ${w.id} (${w.name}, ${w.stageCount} stages)`).join('\n')}`;
        return { handled: true, replyText: text, action: base.action };
      }
      if (sub === 'run' && subParts[1] && runtime.runWorkflow) {
        const res = await runtime.runWorkflow(subParts[1]);
        return {
          handled: true,
          replyText: `[工作流 ${subParts[1]}] 状态: ${res.status}\n${res.summary}`,
          action: base.action,
        };
      }
      return base;
    }
    case 'verify': {
      if (runtime.runVerify) {
        const res = await runtime.runVerify(args || undefined);
        return {
          handled: true,
          replyText: `[自愈验证] ${res.passed ? '通过' : '未通过'}（修复轮次: ${res.attempts}）\n${res.summary}`,
          action: base.action,
        };
      }
      return base;
    }
    case 'compact': {
      if (runtime.compactSession) {
        const res = await runtime.compactSession();
        return {
          handled: true,
          replyText: `[压缩] 已压缩 ${res.removedTurns} 条消息，节省约 ${res.savedTokens} tokens。`,
          action: base.action,
        };
      }
      return base;
    }
    case 'fork': {
      if (runtime.forkSession) {
        const res = await runtime.forkSession(args || undefined);
        return {
          handled: true,
          replyText: `[分叉] 已创建新分支会话: ${res.newSessionId}`,
          action: base.action,
        };
      }
      return base;
    }
    default:
      return base;
  }
}
