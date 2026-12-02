import * as fs from 'node:fs';
import * as path from 'node:path';
import type { WorkflowDefinition, WorkflowStage } from '@mozi/shared';
import { resolveDagExecutionTiers } from './dag.js';

function stripQuotes(s: string): string {
  const t = s.trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
    return t.slice(1, -1);
  }
  return t;
}

function parseInlineArray(raw: string): string[] {
  const inner = raw.trim().replace(/^\[/, '').replace(/\]$/, '').trim();
  if (!inner) return [];
  return inner
    .split(',')
    .map((item) => stripQuotes(item))
    .filter(Boolean);
}

/**
 * 解析轻量 YAML 子集为 WorkflowDefinition（支持 id/name/description 与 stages 列表）。
 */
export function parseWorkflowYaml(content: string, fallbackId = 'workflow'): WorkflowDefinition {
  const lines = content.split(/\r?\n/);
  let id = fallbackId;
  let name = fallbackId;
  let description: string | undefined;
  const stages: WorkflowStage[] = [];

  let inStages = false;
  let currentStage: Partial<WorkflowStage> | null = null;
  let activeListKey: 'dependsOn' | null = null;

  const flushStage = (): void => {
    if (currentStage?.id) {
      stages.push({
        id: currentStage.id,
        name: currentStage.name ?? currentStage.id,
        prompt: currentStage.prompt ?? '',
        ...(currentStage.agentRole ? { agentRole: currentStage.agentRole } : {}),
        ...(currentStage.dependsOn?.length ? { dependsOn: currentStage.dependsOn } : {}),
        ...(currentStage.requireApproval ? { requireApproval: true } : {}),
        ...(typeof currentStage.maxRetries === 'number' ? { maxRetries: currentStage.maxRetries } : {}),
      });
    }
    currentStage = null;
    activeListKey = null;
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const indent = rawLine.length - rawLine.trimStart().length;

    if (indent === 0) {
      if (trimmed === 'stages:') {
        inStages = true;
        continue;
      }
      inStages = false;
      const idx = trimmed.indexOf(':');
      if (idx !== -1) {
        const key = trimmed.slice(0, idx).trim();
        const val = stripQuotes(trimmed.slice(idx + 1));
        if (key === 'id' && val) id = val;
        else if (key === 'name' && val) name = val;
        else if (key === 'description' && val) description = val;
      }
      continue;
    }

    if (!inStages) continue;

    if (trimmed.startsWith('- ') && indent <= 4) {
      if (activeListKey === 'dependsOn' && indent >= 4 && !trimmed.includes(':')) {
        if (currentStage) {
          currentStage.dependsOn = currentStage.dependsOn ?? [];
          currentStage.dependsOn.push(stripQuotes(trimmed.slice(2)));
        }
        continue;
      }
      flushStage();
      currentStage = {};
      const rest = trimmed.slice(2).trim();
      const idx = rest.indexOf(':');
      if (idx !== -1) {
        const k = rest.slice(0, idx).trim();
        const v = stripQuotes(rest.slice(idx + 1));
        assignStageField(currentStage, k, v);
      }
      continue;
    }

    if (trimmed.startsWith('- ') && activeListKey === 'dependsOn' && currentStage) {
      currentStage.dependsOn = currentStage.dependsOn ?? [];
      currentStage.dependsOn.push(stripQuotes(trimmed.slice(2)));
      continue;
    }

    const idx = trimmed.indexOf(':');
    if (idx !== -1 && currentStage) {
      const k = trimmed.slice(0, idx).trim();
      const rawVal = trimmed.slice(idx + 1).trim();
      if (k === 'dependsOn') {
        if (!rawVal) {
          activeListKey = 'dependsOn';
          currentStage.dependsOn = [];
        } else {
          activeListKey = null;
          currentStage.dependsOn = parseInlineArray(rawVal);
        }
      } else {
        activeListKey = null;
        assignStageField(currentStage, k, stripQuotes(rawVal));
      }
    }
  }
  flushStage();

  const def: WorkflowDefinition = { id, name, ...(description ? { description } : {}), stages };
  validateWorkflowDefinition(def);
  return def;
}

function assignStageField(stage: Partial<WorkflowStage>, key: string, value: string): void {
  if (key === 'id') stage.id = value;
  else if (key === 'name') stage.name = value;
  else if (key === 'agentRole' || key === 'role') stage.agentRole = value;
  else if (key === 'prompt') stage.prompt = value;
  else if (key === 'requireApproval') stage.requireApproval = value === 'true';
  else if (key === 'maxRetries') {
    const n = parseInt(value, 10);
    if (!Number.isNaN(n)) stage.maxRetries = n;
  } else if (key === 'dependsOn') {
    stage.dependsOn = parseInlineArray(value);
  }
}

export function validateWorkflowDefinition(def: WorkflowDefinition): void {
  if (!def.id || !def.name) {
    throw new Error('Workflow definition requires non-empty id and name');
  }
  if (!Array.isArray(def.stages) || def.stages.length === 0) {
    throw new Error(`Workflow "${def.id}" must contain at least one stage`);
  }
  const seen = new Set<string>();
  for (const s of def.stages) {
    if (!s.id) throw new Error(`Workflow "${def.id}" has a stage without id`);
    if (seen.has(s.id)) throw new Error(`Duplicate stage id "${s.id}" in workflow "${def.id}"`);
    seen.add(s.id);
  }
  // 校验 DAG 无环及依赖合法性
  resolveDagExecutionTiers(def.stages);
}

export function parseWorkflowDefinition(raw: string, filePath?: string): WorkflowDefinition {
  const fallbackId = filePath ? path.basename(filePath, path.extname(filePath)) : 'workflow';
  const trimmed = raw.trim();
  if (trimmed.startsWith('{') || filePath?.endsWith('.json')) {
    const parsed = JSON.parse(trimmed) as WorkflowDefinition;
    validateWorkflowDefinition(parsed);
    return parsed;
  }
  return parseWorkflowYaml(trimmed, fallbackId);
}

export function loadWorkspaceWorkflows(workspaceRoot: string): WorkflowDefinition[] {
  const dir = path.join(workspaceRoot, '.mozi', 'workflows');
  if (!fs.existsSync(dir)) return [];
  const results: WorkflowDefinition[] = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!ent.isFile()) continue;
    const ext = path.extname(ent.name).toLowerCase();
    if (ext !== '.yaml' && ext !== '.yml' && ext !== '.json') continue;
    const full = path.join(dir, ent.name);
    try {
      const content = fs.readFileSync(full, 'utf8');
      results.push(parseWorkflowDefinition(content, full));
    } catch {
      // 忽略损坏的工作流文件，避免阻断其他有效定义
    }
  }
  return results;
}
