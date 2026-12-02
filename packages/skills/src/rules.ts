import * as fs from 'node:fs';
import * as path from 'node:path';
import type { PathRuleDefinition } from '@mozi/shared';

function globMatch(pattern: string, filePath: string): boolean {
  const normPath = filePath.replace(/\\/g, '/');
  const normPattern = pattern.replace(/\\/g, '/');

  if (normPattern === '*' || normPattern === '**') return true;

  // 将通配符转为正则
  const regexStr = '^' + normPattern
    .replace(/\*\*/g, '___DOUBLE_STAR___')
    .replace(/\*/g, '[^/]*')
    .replace(/___DOUBLE_STAR___/g, '.*')
    + '$';

  return new RegExp(regexStr).test(normPath);
}

export function parseRuleMarkdown(content: string, filePath: string): PathRuleDefinition | null {
  const trimmed = content.trim();
  if (!trimmed.startsWith('---')) {
    return {
      id: path.basename(filePath, '.md'),
      matchPatterns: ['**/*'],
      instructions: trimmed,
      sourcePath: filePath,
    };
  }

  const endIdx = trimmed.indexOf('\n---', 3);
  if (endIdx === -1) {
    return null;
  }

  const fm = trimmed.substring(3, endIdx).trim();
  const instructions = trimmed.substring(endIdx + 4).trim();
  const lines = fm.split(/\r?\n/);
  const patterns: string[] = [];

  for (const line of lines) {
    const l = line.trim();
    if (l.startsWith('- ')) {
      patterns.push(l.substring(2).trim().replace(/^['"]|['"]$/g, ''));
    } else if (l.startsWith('match:')) {
      const rest = l.substring(6).trim();
      if (rest.startsWith('[') && rest.endsWith(']')) {
        const inner = rest.slice(1, -1).trim();
        for (const part of inner.split(',')) {
          const clean = part.trim().replace(/^['"]|['"]$/g, '');
          if (clean) patterns.push(clean);
        }
      } else if (rest) {
        patterns.push(rest.replace(/^['"]|['"]$/g, ''));
      }
    }
  }

  return {
    id: path.basename(filePath, '.md'),
    matchPatterns: patterns.length > 0 ? patterns : ['**/*'],
    instructions,
    sourcePath: filePath,
  };
}

export function loadPathRules(workspaceRoot: string): PathRuleDefinition[] {
  const rulesDir = path.join(workspaceRoot, '.mozi', 'rules');
  if (!fs.existsSync(rulesDir)) return [];

  const rules: PathRuleDefinition[] = [];
  const files = fs.readdirSync(rulesDir);
  for (const f of files) {
    if (f.endsWith('.md')) {
      const full = path.join(rulesDir, f);
      try {
        const content = fs.readFileSync(full, 'utf8');
        const rule = parseRuleMarkdown(content, full);
        if (rule) rules.push(rule);
      } catch {
        // ignore
      }
    }
  }

  return rules;
}

export function findApplicableRules(targetFilePath: string, rules: PathRuleDefinition[]): PathRuleDefinition[] {
  const matched: PathRuleDefinition[] = [];
  for (const r of rules) {
    for (const pat of r.matchPatterns) {
      if (globMatch(pat, targetFilePath)) {
        matched.push(r);
        break;
      }
    }
  }
  return matched;
}
