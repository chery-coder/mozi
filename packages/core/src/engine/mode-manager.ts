/**
 * Mode Manager: Chat | Work | Codex 模式切换与工具过滤器定义
 */

export type OperatingMode = 'chat' | 'work' | 'codex';

export interface ModeConfig {
  mode: OperatingMode;
  name: string;
  description: string;
  defaultReasoning: 'low' | 'medium' | 'high';
  allowedToolPrefixes?: string[];
  systemPromptAddon: string;
}

export const MODE_CONFIGS: Record<OperatingMode, ModeConfig> = {
  chat: {
    mode: 'chat',
    name: 'Chat',
    description: '问答、解释、头脑风暴、短文撰写、搜索与材料总结',
    defaultReasoning: 'medium',
    systemPromptAddon: '【工作模式: Chat】针对即时问答与沟通优化。注重结构清晰、响应迅速与交互引导。',
  },
  work: {
    mode: 'work',
    name: 'ChatGPT Work',
    description: '有明确完成标准、多步骤并产出可审阅结果（报告、表格、PPT、PDF、工作流等）',
    defaultReasoning: 'high',
    systemPromptAddon: '【工作模式: Work】面向可交付产物。注重长流程推进、进度反馈、主动提问与产物构建。',
  },
  codex: {
    mode: 'codex',
    name: 'Codex',
    description: '面向工程、终端命令、Git仓库、代码审查与多子代理协作',
    defaultReasoning: 'high',
    systemPromptAddon: '【工作模式: Codex】面向专业代码工程代理。提供严谨的代码分析、终端指令、Git审查与安全策略。',
  },
};

export class ModeManager {
  private currentMode: OperatingMode = 'codex';

  public getMode(): OperatingMode {
    return this.currentMode;
  }

  public setMode(mode: OperatingMode): ModeConfig {
    if (MODE_CONFIGS[mode]) {
      this.currentMode = mode;
    }
    return MODE_CONFIGS[this.currentMode];
  }

  public getModeConfig(): ModeConfig {
    return MODE_CONFIGS[this.currentMode];
  }
}
