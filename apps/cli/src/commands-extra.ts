import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  PrAutopilotService,
  SkillsManager,
  WorkflowExecutor,
  autoApproveGateway,
  createEngineAsync,
  loadWorkspaceWorkflows,
} from '@mozi/core';
import { OpenAICompatibleProvider, ProviderRegistry, ScriptedProvider } from '@mozi/providers';
import type { Command } from 'commander';

export interface McpConfigEntry {
  id: string;
  command: string;
  args: string[];
  enabled: boolean;
}

export function defaultMcpConfigPath(): string {
  return path.join(os.homedir(), '.mozi', 'mcp.json');
}

export function loadMcpConfig(filePath = defaultMcpConfigPath()): McpConfigEntry[] {
  try {
    if (!fs.existsSync(filePath)) return [];
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as { servers?: McpConfigEntry[] };
    return Array.isArray(parsed.servers) ? parsed.servers : [];
  } catch {
    return [];
  }
}

export function saveMcpConfig(servers: McpConfigEntry[], filePath = defaultMcpConfigPath()): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify({ servers }, null, 2), 'utf8');
}

export function initSkillScaffold(workspaceRoot: string, skillId: string): string {
  const safeId = skillId.replace(/[^a-zA-Z0-9_-]/g, '-').toLowerCase();
  const dir = path.join(workspaceRoot, '.mozi', 'skills', safeId);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'SKILL.md');
  if (!fs.existsSync(file)) {
    fs.writeFileSync(
      file,
      [
        '---',
        `id: ${safeId}`,
        `name: ${safeId}`,
        'description: 自定义 Mozi 技能',
        'version: 1.0.0',
        'triggers:',
        `  - ${safeId}`,
        '---',
        '',
        `# ${safeId} 执行规范`,
        '',
        '请在此编写该技能的领域 SOP、检查清单与输出要求。',
      ].join('\n'),
      'utf8',
    );
  }
  return file;
}

function buildCliProviders(): ProviderRegistry {
  const reg = new ProviderRegistry();
  const base = process.env.MOZI_BASE_URL;
  const key = process.env.MOZI_API_KEY;
  const model = process.env.MOZI_MODEL ?? 'deepseek-chat';
  if (base && key) {
    reg.register(new OpenAICompatibleProvider({ baseUrl: base, apiKey: () => key, model }));
    reg.alias('executor', model);
    reg.alias(model, model);
    reg.alias('deepseek-chat', model);
    return reg;
  }
  reg.register(new ScriptedProvider([{ content: '（离线演示模式结果）' }], 'demo', model));
  reg.alias('executor', 'demo');
  reg.alias(model, 'demo');
  reg.alias('deepseek-chat', 'demo');
  return reg;
}

export function registerExtraCommands(program: Command): void {
  // ── mozi skill ──
  const skill = program.command('skill').description('管理 Mozi 技能（.mozi/skills 与 ~/.mozi/skills）');

  skill
    .command('list')
    .description('列出已加载的工作区与全局技能及路径规则')
    .option('--workspace <dir>', '工作区路径', process.cwd())
    .action((opts: { workspace: string }) => {
      const mgr = new SkillsManager(opts.workspace);
      const list = mgr.getSkills();
      if (!list.length) {
        console.log('未发现自定义技能（可使用 `mozi skill init <id>` 创建）。');
      } else {
        for (const s of list) {
          console.log(`${s.id} [${s.scope}] ${s.name} — triggers=[${s.triggers.join(', ')}]`);
        }
      }
      const rules = mgr.getRules();
      if (rules.length) {
        console.log(`\n已加载路径规则 (${rules.length}):`);
        for (const r of rules) {
          console.log(`  - ${r.id}: ${r.matchPatterns.join(', ')}`);
        }
      }
    });

  skill
    .command('init <id>')
    .description('在当前工作区 .mozi/skills/<id>/ 创建 SKILL.md 脚手架')
    .option('--workspace <dir>', '工作区路径', process.cwd())
    .action((id: string, opts: { workspace: string }) => {
      const file = initSkillScaffold(opts.workspace, id);
      console.log(`已创建技能模板: ${file}`);
    });

  skill
    .command('test <prompt...>')
    .description('测试某句输入会命中哪些技能及匹配分值')
    .option('--workspace <dir>', '工作区路径', process.cwd())
    .action((promptParts: string[], opts: { workspace: string }) => {
      const prompt = promptParts.join(' ');
      const mgr = new SkillsManager(opts.workspace);
      const hits = mgr.matchSkills(prompt);
      if (!hits.length) {
        console.log('未命中任何技能。');
        return;
      }
      for (const h of hits) {
        console.log(`score=${h.score}  skill=${h.skill.id} (${h.skill.name})  trigger=${h.matchedTrigger}`);
      }
    });

  // ── mozi workflow ──
  const wf = program.command('workflow').description('列出或执行 .mozi/workflows 中的 DAG 工作流');

  wf.command('list')
    .description('列出当前工作区工作流')
    .option('--workspace <dir>', '工作区路径', process.cwd())
    .action((opts: { workspace: string }) => {
      const list = loadWorkspaceWorkflows(opts.workspace);
      if (!list.length) {
        console.log('当前工作区 .mozi/workflows 下暂无工作流定义。');
        return;
      }
      for (const w of list) {
        console.log(`${w.id}  ${w.name}  (${w.stages.length} stages)`);
      }
    });

  wf.command('run <id>')
    .description('执行指定 ID 的工作流')
    .option('--workspace <dir>', '工作区路径', process.cwd())
    .option('--yes', '自动放行需要审批的阶段门禁')
    .action(async (id: string, opts: { workspace: string; yes?: boolean }) => {
      const defs = loadWorkspaceWorkflows(opts.workspace);
      const def = defs.find((d) => d.id === id);
      if (!def) {
        console.error(`未找到工作流: ${id}`);
        process.exitCode = 1;
        return;
      }
      const sessionDir = process.env.MOZI_SESSION_DIR ?? path.join(os.homedir(), '.mozi', 'sessions');
      const created = await createEngineAsync({
        sessionDir,
        workspaceRoot: opts.workspace,
        providers: buildCliProviders(),
        approval: autoApproveGateway(opts.yes ? 'allow' : 'deny'),
        policyMode: opts.yes ? 'full-auto' : 'auto',
      });
      try {
        const exec = new WorkflowExecutor({
          runStage: async (stage, ctx) => {
            const prev = Object.entries(ctx.previousOutputs)
              .map(([k, v]) => `[${k}]\n${v}`)
              .join('\n\n');
            const text = prev ? `${prev}\n\n[${stage.name}]\n${stage.prompt}` : `[${stage.name}]\n${stage.prompt}`;
            let output = '';
            for await (const ev of created.engine.run({
              sessionId: `cli-wf-${def.id}-${stage.id}-${Date.now().toString(36)}`,
              text,
            })) {
              if (ev.type === 'message.completed' && ev.message.content) output = ev.message.content;
            }
            return { output };
          },
          requestApproval: async () => Boolean(opts.yes),
        });
        const res = await exec.execute(def);
        console.log(`[workflow ${def.id}] status=${res.status} duration=${res.durationMs}ms`);
        for (const s of Object.values(res.stageResults)) {
          console.log(`  - ${s.stageId}: ${s.status} (${s.durationMs}ms)${s.error ? ` ${s.error}` : ''}`);
        }
        if (res.status !== 'completed') process.exitCode = 1;
      } finally {
        await created.dispose();
      }
    });

  // ── mozi mcp ──
  const mcp = program.command('mcp').description('管理本地 MCP 服务器配置 (~/.mozi/mcp.json)');

  mcp
    .command('list')
    .description('列出已配置的 MCP 服务器')
    .action(() => {
      const list = loadMcpConfig();
      if (!list.length) {
        console.log('暂无 MCP 服务器配置。');
        return;
      }
      for (const s of list) {
        console.log(`${s.id}  [${s.enabled ? 'on' : 'off'}]  ${s.command} ${s.args.join(' ')}`);
      }
    });

  mcp
    .command('add <id> <command> [args...]')
    .description('添加或更新一个 stdio MCP 服务器')
    .action((id: string, command: string, args: string[]) => {
      const list = loadMcpConfig().filter((s) => s.id !== id);
      list.push({ id, command, args, enabled: true });
      saveMcpConfig(list);
      console.log(`已保存 MCP 服务器: ${id} (${command} ${args.join(' ')})`);
    });

  mcp
    .command('remove <id>')
    .description('移除指定 MCP 服务器')
    .action((id: string) => {
      const prev = loadMcpConfig();
      const next = prev.filter((s) => s.id !== id);
      saveMcpConfig(next);
      console.log(prev.length !== next.length ? `已移除 MCP 服务器: ${id}` : `未找到 MCP 服务器: ${id}`);
    });

  // ── mozi autopilot ──
  const auto = program.command('autopilot').description('自治 PR 审阅与 CI 故障自愈模板');

  auto
    .command('review <prNumber>')
    .description('基于 gh pr diff 对指定 PR 执行工程级 Code Review')
    .option('--workspace <dir>', '仓库路径', process.cwd())
    .option('--post-comment', '将审阅结论回写到 PR 评论（默认仅终端输出）')
    .action(async (prNum: string, opts: { workspace: string; postComment?: boolean }) => {
      const sessionDir = process.env.MOZI_SESSION_DIR ?? path.join(os.homedir(), '.mozi', 'sessions');
      const created = await createEngineAsync({
        sessionDir,
        workspaceRoot: opts.workspace,
        providers: buildCliProviders(),
        approval: autoApproveGateway('deny'),
        policyMode: 'readonly',
      });
      try {
        const svc = new PrAutopilotService();
        const report = await svc.reviewPullRequest({
          workspaceRoot: opts.workspace,
          prNumber: Number(prNum),
          engine: created.engine,
          postComment: Boolean(opts.postComment),
        });
        console.log(`# PR #${report.prNumber}: ${report.title}\n\n${report.reviewMarkdown}`);
      } finally {
        await created.dispose();
      }
    });
}
