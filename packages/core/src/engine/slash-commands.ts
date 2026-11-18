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
    default:
      return {
        handled: true,
        replyText: `[系统] 已执行命令 /${cmd} ${args}`,
        action: { type: 'EXECUTE_SLASH', payload: { command: cmd, args } },
      };
  }
}
