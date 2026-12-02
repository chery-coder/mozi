import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import type { SkillDefinition } from '@mozi/shared';

export function parseSkillMarkdown(content: string, filePath: string, scope: 'workspace' | 'global'): SkillDefinition | null {
  const trimmed = content.trim();
  if (!trimmed.startsWith('---')) {
    return null;
  }

  const endFmIdx = trimmed.indexOf('\n---', 3);
  if (endFmIdx === -1) {
    return null;
  }

  const fmContent = trimmed.substring(3, endFmIdx).trim();
  const instructions = trimmed.substring(endFmIdx + 4).trim();

  const lines = fmContent.split(/\r?\n/);
  const metadata: Record<string, any> = {};
  let currentKey = '';
  let inArray = false;

  for (const line of lines) {
    const l = line.trim();
    if (!l || l.startsWith('#')) continue;

    if (l.startsWith('- ') && inArray && currentKey) {
      if (!Array.isArray(metadata[currentKey])) {
        metadata[currentKey] = [];
      }
      metadata[currentKey].push(l.substring(2).trim().replace(/^['"]|['"]$/g, ''));
      continue;
    }

    const colonIdx = l.indexOf(':');
    if (colonIdx !== -1) {
      currentKey = l.substring(0, colonIdx).trim();
      const val = l.substring(colonIdx + 1).trim();
      if (!val) {
        inArray = true;
        metadata[currentKey] = [];
      } else {
        inArray = false;
        metadata[currentKey] = val.replace(/^['"]|['"]$/g, '');
      }
    }
  }

  const baseId = path.basename(path.dirname(filePath));
  const id = metadata.id || (baseId !== 'skills' ? baseId : path.basename(filePath, '.md'));
  const name = metadata.name || id;
  const description = metadata.description || '';
  let triggers: string[] = [];

  if (Array.isArray(metadata.triggers)) {
    triggers = metadata.triggers;
  } else if (typeof metadata.triggers === 'string') {
    triggers = metadata.triggers.split(',').map((t: string) => t.trim()).filter(Boolean);
  }

  return {
    id,
    name,
    description,
    triggers,
    instructions,
    sourcePath: filePath,
    scope,
    ...(typeof metadata.icon === 'string' && metadata.icon ? { icon: metadata.icon } : {}),
    ...(typeof metadata.version === 'string' && metadata.version ? { version: metadata.version } : {}),
  };
}

export function loadSkillsFromDirectory(dir: string, scope: 'workspace' | 'global'): SkillDefinition[] {
  if (!fs.existsSync(dir)) return [];
  const skills: SkillDefinition[] = [];

  function walk(current: string) {
    const entries = fs.readdirSync(current, { withFileTypes: true });
    for (const ent of entries) {
      const full = path.join(current, ent.name);
      if (ent.isDirectory()) {
        walk(full);
      } else if (ent.isFile() && (ent.name === 'SKILL.md' || ent.name.endsWith('.skill.md'))) {
        try {
          const content = fs.readFileSync(full, 'utf8');
          const skill = parseSkillMarkdown(content, full, scope);
          if (skill) skills.push(skill);
        } catch {
          // ignore corrupted skill
        }
      }
    }
  }

  walk(dir);
  return skills;
}

export function loadAllSkills(workspaceRoot: string): SkillDefinition[] {
  const wsSkillsDir = path.join(workspaceRoot, '.mozi', 'skills');
  const globalSkillsDir = path.join(os.homedir(), '.mozi', 'skills');

  const wsSkills = loadSkillsFromDirectory(wsSkillsDir, 'workspace');
  const globalSkills = loadSkillsFromDirectory(globalSkillsDir, 'global');

  // 工作区优先级高于全局同名技能
  const skillMap = new Map<string, SkillDefinition>();
  for (const s of globalSkills) {
    skillMap.set(s.id, s);
  }
  for (const s of wsSkills) {
    skillMap.set(s.id, s);
  }

  return Array.from(skillMap.values());
}
