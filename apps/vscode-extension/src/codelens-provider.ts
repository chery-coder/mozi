import type { CodeLensLike, DiagnosticLike, TextDocumentLike, VscodeApiLike } from './vscode-types.js';

const DECL_PATTERNS = [
  /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+([A-Za-z0-9_$]+)/,
  /^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([A-Za-z0-9_$]+)/,
  /^\s*(?:async\s+)?def\s+([A-Za-z0-9_]+)\s*\(/,
  /^\s*func\s+(?:\([^)]+\)\s+)?([A-Za-z0-9_]+)\s*\(/,
  /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?fn\s+([A-Za-z0-9_]+)/,
];

/**
 * 内联 CodeLens 提供者：在函数/类声明行与诊断错误行上方提供一键解释、重构、生成单测与修复动作。
 */
export class MoziCodeLensProvider {
  constructor(private readonly vscodeApi: VscodeApiLike) {}

  public provideCodeLenses(document: TextDocumentLike): CodeLensLike[] {
    const lenses: CodeLensLike[] = [];
    const maxLines = Math.min(document.lineCount, 1500);

    for (let i = 0; i < maxLines; i++) {
      const lineObj = document.lineAt(i);
      const text = lineObj.text;
      for (const pat of DECL_PATTERNS) {
        const m = pat.exec(text);
        if (m?.[1]) {
          lenses.push(
            {
              range: lineObj.range,
              command: {
                title: 'Mozi: 解释',
                command: 'mozi.explainSelection',
                arguments: [{ file: document.uri.fsPath, line: i + 1, symbol: m[1] }],
              },
            },
            {
              range: lineObj.range,
              command: {
                title: 'Mozi: 重构',
                command: 'mozi.refactorSelection',
                arguments: [{ file: document.uri.fsPath, line: i + 1, symbol: m[1] }],
              },
            },
            {
              range: lineObj.range,
              command: {
                title: 'Mozi: 单测',
                command: 'mozi.generateTests',
                arguments: [{ file: document.uri.fsPath, line: i + 1, symbol: m[1] }],
              },
            },
          );
          break;
        }
      }
    }

    // 针对当前文件的 Error 级别诊断挂入「一键修复诊断」CodeLens
    const rawDiags = this.vscodeApi.languages.getDiagnostics(document.uri);
    const diags = Array.isArray(rawDiags) ? (rawDiags as DiagnosticLike[]) : [];
    const seenDiagLines = new Set<number>();
    for (const d of diags) {
      if (d && typeof d.severity === 'number' && d.severity === 0 && d.range) {
        const line = d.range.start.line;
        if (seenDiagLines.has(line)) continue;
        seenDiagLines.add(line);
        lenses.push({
          range: d.range,
          command: {
            title: 'Mozi: 修复错误',
            command: 'mozi.fixDiagnostic',
            arguments: [{ file: document.uri.fsPath, line: line + 1, message: d.message }],
          },
        });
      }
    }

    return lenses;
  }
}
