import type { CodeOutlineResult, SymbolOutlineItem } from '@mozi/shared';

export function detectLanguage(filePath: string): string {
  const ext = filePath.split('.').pop()?.toLowerCase() || '';
  switch (ext) {
    case 'ts':
    case 'tsx':
      return 'typescript';
    case 'js':
    case 'jsx':
    case 'mjs':
    case 'cjs':
      return 'javascript';
    case 'py':
      return 'python';
    case 'go':
      return 'go';
    case 'rs':
      return 'rust';
    case 'java':
      return 'java';
    case 'json':
      return 'json';
    default:
      return 'generic';
  }
}

export function extractOutline(code: string, filePath: string): CodeOutlineResult {
  const language = detectLanguage(filePath);
  const lines = code.split(/\r?\n/);
  const items: SymbolOutlineItem[] = [];

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    if (rawLine === undefined) continue;
    const line = rawLine;
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('#') || trimmed.startsWith('/*')) {
      continue;
    }

    if (language === 'typescript' || language === 'javascript') {
      const classMatch = trimmed.match(/^(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([A-Za-z0-9_$]+)/);
      if (classMatch && classMatch[1]) {
        items.push({
          name: classMatch[1],
          kind: 'class',
          signature: trimmed.split('{')[0]?.trim() || trimmed,
          exported: trimmed.startsWith('export'),
          range: { startLine: i + 1, endLine: i + 1 },
        });
        continue;
      }

      const ifaceMatch = trimmed.match(/^(?:export\s+)?interface\s+([A-Za-z0-9_$]+)/);
      if (ifaceMatch && ifaceMatch[1]) {
        items.push({
          name: ifaceMatch[1],
          kind: 'interface',
          signature: trimmed.split('{')[0]?.trim() || trimmed,
          exported: trimmed.startsWith('export'),
          range: { startLine: i + 1, endLine: i + 1 },
        });
        continue;
      }

      const typeMatch = trimmed.match(/^(?:export\s+)?type\s+([A-Za-z0-9_$]+)/);
      if (typeMatch && typeMatch[1]) {
        items.push({
          name: typeMatch[1],
          kind: 'type',
          signature: trimmed.split('=')[0]?.trim() || trimmed,
          exported: trimmed.startsWith('export'),
          range: { startLine: i + 1, endLine: i + 1 },
        });
        continue;
      }

      const fnMatch = trimmed.match(/^(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(([^)]*)\)/);
      if (fnMatch && fnMatch[1]) {
        items.push({
          name: fnMatch[1],
          kind: 'function',
          signature: trimmed.split('{')[0]?.trim() || trimmed,
          exported: trimmed.startsWith('export'),
          range: { startLine: i + 1, endLine: i + 1 },
        });
        continue;
      }

      const arrowFnMatch = trimmed.match(/^(?:export\s+)?(?:const|let|var)\s+([A-Za-z0-9_$]+)\s*=\s*(?:async\s*)?\(([^)]*)\)\s*(?::\s*[^=]+)?\s*=>/);
      if (arrowFnMatch && arrowFnMatch[1]) {
        items.push({
          name: arrowFnMatch[1],
          kind: 'function',
          signature: (trimmed.split('=>')[0]?.trim() || trimmed) + '=> ...',
          exported: trimmed.startsWith('export'),
          range: { startLine: i + 1, endLine: i + 1 },
        });
        continue;
      }
    } else if (language === 'python') {
      const pyClassMatch = trimmed.match(/^class\s+([A-Za-z0-9_]+)(?:\(([^)]*)\))?:/);
      if (pyClassMatch && pyClassMatch[1]) {
        items.push({
          name: pyClassMatch[1],
          kind: 'class',
          signature: trimmed.replace(/:$/, ''),
          exported: !pyClassMatch[1].startsWith('_'),
          range: { startLine: i + 1, endLine: i + 1 },
        });
        continue;
      }

      const pyDefMatch = trimmed.match(/^(?:async\s+)?def\s+([A-Za-z0-9_]+)\s*\(([^)]*)\)/);
      if (pyDefMatch && pyDefMatch[1]) {
        items.push({
          name: pyDefMatch[1],
          kind: line.startsWith('    ') || line.startsWith('\t') ? 'method' : 'function',
          signature: trimmed.split(':')[0]?.trim() || trimmed,
          exported: !pyDefMatch[1].startsWith('_'),
          range: { startLine: i + 1, endLine: i + 1 },
        });
        continue;
      }
    } else if (language === 'go') {
      const goFnMatch = trimmed.match(/^func\s+(?:\(([^)]+)\)\s+)?([A-Za-z0-9_]+)\s*\(([^)]*)\)/);
      if (goFnMatch && goFnMatch[2]) {
        const isMethod = !!goFnMatch[1];
        const name = goFnMatch[2];
        items.push({
          name,
          kind: isMethod ? 'method' : 'function',
          signature: trimmed.split('{')[0]?.trim() || trimmed,
          exported: /^[A-Z]/.test(name),
          range: { startLine: i + 1, endLine: i + 1 },
        });
        continue;
      }

      const goTypeMatch = trimmed.match(/^type\s+([A-Za-z0-9_]+)\s+(struct|interface)/);
      if (goTypeMatch && goTypeMatch[1] && goTypeMatch[2]) {
        items.push({
          name: goTypeMatch[1],
          kind: goTypeMatch[2] === 'struct' ? 'class' : 'interface',
          signature: trimmed.split('{')[0]?.trim() || trimmed,
          exported: /^[A-Z]/.test(goTypeMatch[1]),
          range: { startLine: i + 1, endLine: i + 1 },
        });
        continue;
      }
    }
  }

  const compactLines: string[] = [`// Outline: ${filePath} (${items.length} symbols)`];
  for (const item of items) {
    const exp = item.exported ? ' [export]' : '';
    compactLines.push(`L${item.range.startLine}: ${item.kind} ${item.name}${exp} -> ${item.signature}`);
  }

  return {
    filePath,
    language,
    outline: items,
    compactText: compactLines.join('\n'),
  };
}
