import { createRequire } from 'node:module';
import type { CodeOutlineResult, SymbolKind, SymbolOutlineItem } from '@mozi/shared';

type TsModule = typeof import('typescript');

let cachedTs: TsModule | null | undefined;
function loadTypeScript(): TsModule | null {
  if (cachedTs !== undefined) return cachedTs;
  try {
    const req = createRequire(import.meta.url);
    cachedTs = req('typescript') as TsModule;
  } catch {
    cachedTs = null;
  }
  return cachedTs;
}

export function detectLanguage(filePath: string): string {
  const ext = filePath.split('.').pop()?.toLowerCase() || '';
  switch (ext) {
    case 'ts':
    case 'tsx':
    case 'mts':
    case 'cts':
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

function findBraceBlockEnd(lines: string[], startIdx: number): number {
  let depth = 0;
  let seenOpen = false;
  for (let i = startIdx; i < lines.length; i++) {
    const line = lines[i] ?? '';
    for (let c = 0; c < line.length; c++) {
      const ch = line[c];
      if (ch === '{') {
        depth++;
        seenOpen = true;
      } else if (ch === '}') {
        depth--;
        if (seenOpen && depth <= 0) return i + 1;
      }
    }
  }
  return startIdx + 1;
}

function findIndentBlockEnd(lines: string[], startIdx: number): number {
  const first = lines[startIdx] ?? '';
  const baseIndent = first.length - first.trimStart().length;
  let endLine = startIdx + 1;
  for (let i = startIdx + 1; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const indent = line.length - line.trimStart().length;
    if (indent <= baseIndent) break;
    endLine = i + 1;
  }
  return endLine;
}

function extractTsAstOutline(code: string, filePath: string, ts: TsModule): SymbolOutlineItem[] {
  const scriptKind = filePath.endsWith('.tsx')
    ? ts.ScriptKind.TSX
    : filePath.endsWith('.jsx')
      ? ts.ScriptKind.JSX
      : filePath.endsWith('.js') || filePath.endsWith('.mjs') || filePath.endsWith('.cjs')
        ? ts.ScriptKind.JS
        : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(filePath, code, ts.ScriptTarget.Latest, true, scriptKind);
  const items: SymbolOutlineItem[] = [];

  const hasExport = (node: import('typescript').Node): boolean => {
    if (!ts.canHaveModifiers(node)) return false;
    const mods = ts.getModifiers(node);
    return !!mods?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
  };

  const getRange = (node: import('typescript').Node): { startLine: number; endLine: number } => {
    const start = sf.getLineAndCharacterOfPosition(node.getStart(sf));
    const end = sf.getLineAndCharacterOfPosition(node.getEnd());
    return { startLine: start.line + 1, endLine: end.line + 1 };
  };

  const firstLineOf = (node: import('typescript').Node): string => {
    const raw = node.getText(sf).split(/\r?\n/)[0] ?? '';
    return raw.split('{')[0]?.trim() || raw.trim();
  };

  const visit = (node: import('typescript').Node): void => {
    if (ts.isClassDeclaration(node) && node.name) {
      const children: SymbolOutlineItem[] = [];
      for (const member of node.members) {
        if (ts.isMethodDeclaration(member) && member.name) {
          children.push({
            name: member.name.getText(sf),
            kind: 'method',
            signature: firstLineOf(member),
            exported: false,
            range: getRange(member),
          });
        } else if (ts.isConstructorDeclaration(member)) {
          children.push({
            name: 'constructor',
            kind: 'method',
            signature: firstLineOf(member),
            exported: false,
            range: getRange(member),
          });
        } else if (ts.isGetAccessorDeclaration(member) || ts.isSetAccessorDeclaration(member)) {
          children.push({
            name: member.name.getText(sf),
            kind: 'method',
            signature: firstLineOf(member),
            exported: false,
            range: getRange(member),
          });
        }
      }
      items.push({
        name: node.name.text,
        kind: 'class',
        signature: firstLineOf(node),
        exported: hasExport(node),
        ...(children.length > 0 ? { children } : {}),
        range: getRange(node),
      });
      return;
    }

    if (ts.isInterfaceDeclaration(node)) {
      items.push({
        name: node.name.text,
        kind: 'interface',
        signature: firstLineOf(node),
        exported: hasExport(node),
        range: getRange(node),
      });
      return;
    }

    if (ts.isTypeAliasDeclaration(node)) {
      items.push({
        name: node.name.text,
        kind: 'type',
        signature: firstLineOf(node).split('=')[0]?.trim() || firstLineOf(node),
        exported: hasExport(node),
        range: getRange(node),
      });
      return;
    }

    if (ts.isEnumDeclaration(node)) {
      items.push({
        name: node.name.text,
        kind: 'type',
        signature: firstLineOf(node),
        exported: hasExport(node),
        range: getRange(node),
      });
      return;
    }

    if (ts.isFunctionDeclaration(node) && node.name) {
      items.push({
        name: node.name.text,
        kind: 'function',
        signature: firstLineOf(node),
        exported: hasExport(node),
        range: getRange(node),
      });
      return;
    }

    if (ts.isVariableStatement(node)) {
      const exported = hasExport(node);
      for (const decl of node.declarationList.declarations) {
        if (!ts.isIdentifier(decl.name)) continue;
        const init = decl.initializer;
        if (init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init))) {
          const sig = `${exported ? 'export ' : ''}const ${decl.name.text} = ${firstLineOf(init)}`;
          items.push({
            name: decl.name.text,
            kind: 'function',
            signature: sig,
            exported,
            range: getRange(node),
          });
        } else if (exported) {
          items.push({
            name: decl.name.text,
            kind: 'variable',
            signature: firstLineOf(node).slice(0, 120),
            exported: true,
            range: getRange(node),
          });
        }
      }
      return;
    }

    if (ts.isModuleDeclaration(node) && ts.isIdentifier(node.name)) {
      items.push({
        name: node.name.text,
        kind: 'module',
        signature: firstLineOf(node),
        exported: hasExport(node),
        range: getRange(node),
      });
      return;
    }
  };

  for (const stmt of sf.statements) {
    visit(stmt);
  }
  return items;
}

function formatOutlineItems(items: SymbolOutlineItem[], indent = ''): string[] {
  const out: string[] = [];
  for (const item of items) {
    const exp = item.exported ? ' [export]' : '';
    const span =
      item.range.endLine > item.range.startLine
        ? `L${item.range.startLine}-L${item.range.endLine}`
        : `L${item.range.startLine}`;
    out.push(`${indent}${span}: ${item.kind} ${item.name}${exp} -> ${item.signature}`);
    if (item.children?.length) {
      out.push(...formatOutlineItems(item.children, `${indent}  `));
    }
  }
  return out;
}

function countSymbols(items: SymbolOutlineItem[]): number {
  let total = 0;
  for (const item of items) {
    total++;
    if (item.children?.length) total += countSymbols(item.children);
  }
  return total;
}

export function extractOutline(code: string, filePath: string): CodeOutlineResult {
  const language = detectLanguage(filePath);
  let items: SymbolOutlineItem[] = [];

  if (language === 'typescript' || language === 'javascript') {
    const ts = loadTypeScript();
    if (ts) {
      items = extractTsAstOutline(code, filePath, ts);
    }
  }

  if (items.length === 0) {
    const lines = code.split(/\r?\n/);
    let activePyClass: { item: SymbolOutlineItem; endLine: number } | null = null;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line === undefined) continue;
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('#') || trimmed.startsWith('/*')) {
        continue;
      }

      if (language === 'typescript' || language === 'javascript') {
        const classMatch = trimmed.match(/^(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([A-Za-z0-9_$]+)/);
        if (classMatch?.[1]) {
          items.push({
            name: classMatch[1],
            kind: 'class',
            signature: trimmed.split('{')[0]?.trim() || trimmed,
            exported: trimmed.startsWith('export'),
            range: { startLine: i + 1, endLine: findBraceBlockEnd(lines, i) },
          });
          continue;
        }
        const ifaceMatch = trimmed.match(/^(?:export\s+)?interface\s+([A-Za-z0-9_$]+)/);
        if (ifaceMatch?.[1]) {
          items.push({
            name: ifaceMatch[1],
            kind: 'interface',
            signature: trimmed.split('{')[0]?.trim() || trimmed,
            exported: trimmed.startsWith('export'),
            range: { startLine: i + 1, endLine: findBraceBlockEnd(lines, i) },
          });
          continue;
        }
        const typeMatch = trimmed.match(/^(?:export\s+)?type\s+([A-Za-z0-9_$]+)/);
        if (typeMatch?.[1]) {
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
        if (fnMatch?.[1]) {
          items.push({
            name: fnMatch[1],
            kind: 'function',
            signature: trimmed.split('{')[0]?.trim() || trimmed,
            exported: trimmed.startsWith('export'),
            range: { startLine: i + 1, endLine: findBraceBlockEnd(lines, i) },
          });
          continue;
        }
        const arrowFnMatch = trimmed.match(/^(?:export\s+)?(?:const|let|var)\s+([A-Za-z0-9_$]+)\s*=\s*(?:async\s*)?\(([^)]*)\)\s*(?::\s*[^=]+)?\s*=>/);
        if (arrowFnMatch?.[1]) {
          items.push({
            name: arrowFnMatch[1],
            kind: 'function',
            signature: `${trimmed.split('=>')[0]?.trim() || trimmed} => ...`,
            exported: trimmed.startsWith('export'),
            range: { startLine: i + 1, endLine: findBraceBlockEnd(lines, i) },
          });
          continue;
        }
      } else if (language === 'python') {
        if (activePyClass && i + 1 > activePyClass.endLine) {
          activePyClass = null;
        }
        const pyClassMatch = trimmed.match(/^class\s+([A-Za-z0-9_]+)(?:\(([^)]*)\))?:/);
        if (pyClassMatch?.[1]) {
          const endLine = findIndentBlockEnd(lines, i);
          const item: SymbolOutlineItem = {
            name: pyClassMatch[1],
            kind: 'class',
            signature: trimmed.replace(/:$/, ''),
            exported: !pyClassMatch[1].startsWith('_'),
            children: [],
            range: { startLine: i + 1, endLine },
          };
          items.push(item);
          activePyClass = { item, endLine };
          continue;
        }
        const pyDefMatch = trimmed.match(/^(?:async\s+)?def\s+([A-Za-z0-9_]+)\s*\(([^)]*)\)/);
        if (pyDefMatch?.[1]) {
          const indented = line.startsWith(' ') || line.startsWith('\t');
          const item: SymbolOutlineItem = {
            name: pyDefMatch[1],
            kind: indented ? 'method' : 'function',
            signature: trimmed.split(':')[0]?.trim() || trimmed,
            exported: !pyDefMatch[1].startsWith('_'),
            range: { startLine: i + 1, endLine: findIndentBlockEnd(lines, i) },
          };
          if (indented && activePyClass) {
            activePyClass.item.children?.push(item);
          } else {
            items.push(item);
          }
          continue;
        }
      } else if (language === 'go') {
        const goFnMatch = trimmed.match(/^func\s+(?:\(([^)]+)\)\s+)?([A-Za-z0-9_]+)\s*\(([^)]*)\)/);
        if (goFnMatch?.[2]) {
          const isMethod = !!goFnMatch[1];
          const name = goFnMatch[2];
          items.push({
            name,
            kind: isMethod ? 'method' : 'function',
            signature: trimmed.split('{')[0]?.trim() || trimmed,
            exported: /^[A-Z]/.test(name),
            range: { startLine: i + 1, endLine: findBraceBlockEnd(lines, i) },
          });
          continue;
        }
        const goTypeMatch = trimmed.match(/^type\s+([A-Za-z0-9_]+)\s+(struct|interface)/);
        if (goTypeMatch?.[1] && goTypeMatch[2]) {
          items.push({
            name: goTypeMatch[1],
            kind: goTypeMatch[2] === 'struct' ? 'class' : 'interface',
            signature: trimmed.split('{')[0]?.trim() || trimmed,
            exported: /^[A-Z]/.test(goTypeMatch[1]),
            range: { startLine: i + 1, endLine: findBraceBlockEnd(lines, i) },
          });
          continue;
        }
      } else if (language === 'rust') {
        const rsFnMatch = trimmed.match(/^(pub(?:\([^)]*\))?\s+)?(?:async\s+)?fn\s+([A-Za-z0-9_]+)/);
        if (rsFnMatch?.[2]) {
          items.push({
            name: rsFnMatch[2],
            kind: line.startsWith(' ') || line.startsWith('\t') ? 'method' : 'function',
            signature: trimmed.split('{')[0]?.trim() || trimmed,
            exported: Boolean(rsFnMatch[1]),
            range: { startLine: i + 1, endLine: findBraceBlockEnd(lines, i) },
          });
          continue;
        }
        const rsTypeMatch = trimmed.match(/^(pub(?:\([^)]*\))?\s+)?(struct|enum|trait|mod)\s+([A-Za-z0-9_]+)/);
        if (rsTypeMatch?.[3] && rsTypeMatch[2]) {
          const kindMap: Record<string, SymbolKind> = {
            struct: 'class',
            enum: 'type',
            trait: 'interface',
            mod: 'module',
          };
          items.push({
            name: rsTypeMatch[3],
            kind: kindMap[rsTypeMatch[2]] ?? 'type',
            signature: trimmed.split('{')[0]?.trim() || trimmed,
            exported: Boolean(rsTypeMatch[1]),
            range: { startLine: i + 1, endLine: findBraceBlockEnd(lines, i) },
          });
        }
      }
    }
  }

  const totalCount = countSymbols(items);
  const compactLines: string[] = [
    `// Outline: ${filePath} (${totalCount} symbols)`,
    ...formatOutlineItems(items),
  ];

  return {
    filePath,
    language,
    outline: items,
    compactText: compactLines.join('\n'),
  };
}
