import * as path from 'node:path';
import { CodeIntelService } from '@mozi/code-intel';
import type { AgentTool, ToolContext } from './types.js';
import { ok, fail } from './types.js';

const servicesByWorkspace = new Map<string, CodeIntelService>();

function getIntelService(cwd: string): CodeIntelService {
  const normalized = path.resolve(cwd);
  let svc = servicesByWorkspace.get(normalized);
  if (!svc) {
    svc = new CodeIntelService(normalized);
    servicesByWorkspace.set(normalized, svc);
  }
  return svc;
}

/** 释放指定工作区（或全部工作区）持有的 LSP 子进程资源，供引擎 dispose 调用。 */
export async function disposeCodeIntelServices(workspaceRoot?: string): Promise<void> {
  if (workspaceRoot) {
    const normalized = path.resolve(workspaceRoot);
    const svc = servicesByWorkspace.get(normalized);
    if (svc) {
      servicesByWorkspace.delete(normalized);
      await svc.dispose();
    }
    return;
  }
  const all = [...servicesByWorkspace.values()];
  servicesByWorkspace.clear();
  for (const svc of all) {
    await svc.dispose();
  }
}

export const codeOutlineTool: AgentTool<{ path: string }> = {
  name: 'code_outline',
  version: '1.0.0',
  description: '提取指定源文件的类、方法、函数、接口和类型大纲骨架，在极低 Token 消耗下快速了解代码结构。',
  riskLevel: 'read',
  parameters: {
    type: 'object',
    properties: {
      path: { type: 'string', description: '文件相对路径或绝对路径' },
    },
    required: ['path'],
  },
  async execute(input, ctx: ToolContext) {
    const cwd = ctx.workspace.root;
    const service = getIntelService(cwd);
    const outline = await service.getOutline(input.path);
    const res = ok(outline.compactText);
    res.meta = {
      symbolCount: outline.outline.length,
      language: outline.language,
    };
    return res;
  },
};

export const lspDefinitionTool: AgentTool<{ path: string; line: number; character: number }> = {
  name: 'lsp_definition',
  version: '1.0.0',
  description: '通过 LSP 跨文件跳转到符号（变量、函数、类、接口等）的定义位置。',
  riskLevel: 'read',
  parameters: {
    type: 'object',
    properties: {
      path: { type: 'string', description: '源文件路径' },
      line: { type: 'number', description: '行号（从 1 开始）' },
      character: { type: 'number', description: '列号（从 0 开始）' },
    },
    required: ['path', 'line', 'character'],
  },
  async execute(input, ctx: ToolContext) {
    const cwd = ctx.workspace.root;
    const service = getIntelService(cwd);
    const defs = await service.getDefinition(input.path, input.line, input.character);
    if (defs.length === 0) {
      return ok('未找到符号定义位置。');
    }
    const lines = defs.map(
      (d) => `- ${path.relative(cwd, d.filePath)}:L${d.range.start.line}:${d.range.start.character}${d.previewSnippet ? ` -> \`${d.previewSnippet}\`` : ''}`
    );
    const res = ok(`找到 ${defs.length} 处定义：\n${lines.join('\n')}`);
    res.meta = { locations: defs };
    return res;
  },
};

export const lspReferencesTool: AgentTool<{ path: string; line: number; character: number }> = {
  name: 'lsp_references',
  version: '1.0.0',
  description: '查找指定符号在整个项目中的全部引用位置。',
  riskLevel: 'read',
  parameters: {
    type: 'object',
    properties: {
      path: { type: 'string', description: '源文件路径' },
      line: { type: 'number', description: '行号（从 1 开始）' },
      character: { type: 'number', description: '列号（从 0 开始）' },
    },
    required: ['path', 'line', 'character'],
  },
  async execute(input, ctx: ToolContext) {
    const cwd = ctx.workspace.root;
    const service = getIntelService(cwd);
    const refs = await service.getReferences(input.path, input.line, input.character);
    if (refs.length === 0) {
      return ok('未找到符号引用。');
    }
    const lines = refs.slice(0, 30).map(
      (r) => `- ${path.relative(cwd, r.filePath)}:L${r.range.start.line}:${r.range.start.character}${r.previewSnippet ? ` -> \`${r.previewSnippet}\`` : ''}`
    );
    const res = ok(`找到 ${refs.length} 处引用：\n${lines.join('\n')}`);
    res.meta = { count: refs.length };
    return res;
  },
};

export const lspHoverTypeTool: AgentTool<{ path: string; line: number; character: number }> = {
  name: 'lsp_hover_type',
  version: '1.0.0',
  description: '获取指定代码位置符号的类型签名、参数列表及文档说明。',
  riskLevel: 'read',
  parameters: {
    type: 'object',
    properties: {
      path: { type: 'string', description: '源文件路径' },
      line: { type: 'number', description: '行号（从 1 开始）' },
      character: { type: 'number', description: '列号（从 0 开始）' },
    },
    required: ['path', 'line', 'character'],
  },
  async execute(input, ctx: ToolContext) {
    const cwd = ctx.workspace.root;
    const service = getIntelService(cwd);
    const hover = await service.getHover(input.path, input.line, input.character);
    return ok(hover || '无可用的类型或文档信息。');
  },
};
