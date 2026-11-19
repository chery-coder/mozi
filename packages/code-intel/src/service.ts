import * as fs from 'node:fs';
import * as path from 'node:path';
import type { CodeOutlineResult, ILspService, SymbolLocation } from '@mozi/shared';
import { LspClient } from './lsp-client.js';
import { extractOutline } from './outline.js';

export class CodeIntelService implements ILspService {
  private clients = new Map<string, LspClient>();

  constructor(private readonly workspaceRoot: string) {}

  public async startServer(language: string, rootDir: string = this.workspaceRoot): Promise<boolean> {
    if (this.clients.has(language)) {
      return true;
    }

    let command = '';
    let args: string[] = [];

    switch (language) {
      case 'typescript':
      case 'javascript':
        command = 'typescript-language-server';
        args = ['--stdio'];
        break;
      case 'python':
        command = 'pyright-langserver';
        args = ['--stdio'];
        break;
      case 'go':
        command = 'gopls';
        args = ['serve'];
        break;
      case 'rust':
        command = 'rust-analyzer';
        args = [];
        break;
      default:
        return false;
    }

    const client = new LspClient(command, args, rootDir);
    const ok = await client.start();
    if (ok) {
      this.clients.set(language, client);
      return true;
    }
    return false;
  }

  public async getDefinition(file: string, line: number, character: number): Promise<SymbolLocation[]> {
    const fullPath = path.isAbsolute(file) ? file : path.join(this.workspaceRoot, file);
    const client = this.findClientForFile(fullPath);
    if (client && client.isAlive()) {
      const res = await client.getDefinition(fullPath, line, character);
      if (res.length > 0) return res;
    }

    // 启发式源码回退探针
    return this.heuristicFindDefinition(fullPath, line, character);
  }

  public async getReferences(file: string, line: number, character: number): Promise<SymbolLocation[]> {
    const fullPath = path.isAbsolute(file) ? file : path.join(this.workspaceRoot, file);
    const client = this.findClientForFile(fullPath);
    if (client && client.isAlive()) {
      const res = await client.getReferences(fullPath, line, character);
      if (res.length > 0) return res;
    }

    return this.heuristicFindReferences(fullPath, line, character);
  }

  public async getHover(file: string, line: number, character: number): Promise<string | null> {
    const fullPath = path.isAbsolute(file) ? file : path.join(this.workspaceRoot, file);
    const client = this.findClientForFile(fullPath);
    if (client && client.isAlive()) {
      const res = await client.getHover(fullPath, line, character);
      if (res) return res;
    }

    // 启发式读取当前行签名
    try {
      if (!fs.existsSync(fullPath)) return null;
      const content = fs.readFileSync(fullPath, 'utf8');
      const lines = content.split(/\r?\n/);
      const targetLine = lines[line - 1];
      if (!targetLine) return null;
      return `\`\`\`${path.extname(fullPath).replace('.', '')}\n${targetLine.trim()}\n\`\`\``;
    } catch {
      return null;
    }
  }

  public async getOutline(file: string, content?: string): Promise<CodeOutlineResult> {
    const fullPath = path.isAbsolute(file) ? file : path.join(this.workspaceRoot, file);
    const source = content ?? (fs.existsSync(fullPath) ? fs.readFileSync(fullPath, 'utf8') : '');
    return extractOutline(source, fullPath);
  }

  public async dispose(): Promise<void> {
    for (const client of this.clients.values()) {
      await client.dispose();
    }
    this.clients.clear();
  }

  private findClientForFile(filePath: string): LspClient | undefined {
    const ext = path.extname(filePath).toLowerCase();
    if (ext === '.ts' || ext === '.tsx' || ext === '.js' || ext === '.jsx') {
      return this.clients.get('typescript');
    }
    if (ext === '.py') {
      return this.clients.get('python');
    }
    if (ext === '.go') {
      return this.clients.get('go');
    }
    if (ext === '.rs') {
      return this.clients.get('rust');
    }
    return undefined;
  }

  private heuristicFindDefinition(filePath: string, line: number, character: number): SymbolLocation[] {
    try {
      if (!fs.existsSync(filePath)) return [];
      const content = fs.readFileSync(filePath, 'utf8');
      const lines = content.split(/\r?\n/);
      const targetLine = lines[line - 1] ?? '';
      const word = this.extractWordAt(targetLine, character);
      if (!word) return [];

      const pattern = new RegExp(`(?:function|class|interface|type|const|let|var|def)\\s+${word}\\b`);
      for (let i = 0; i < lines.length; i++) {
        const curLine = lines[i];
        if (curLine !== undefined && pattern.test(curLine)) {
          const idx = curLine.indexOf(word);
          return [
            {
              filePath,
              range: {
                start: { line: i + 1, character: idx },
                end: { line: i + 1, character: idx + word.length },
              },
              previewSnippet: curLine.trim(),
            },
          ];
        }
      }
    } catch {
      // ignore
    }
    return [];
  }

  private heuristicFindReferences(filePath: string, line: number, character: number): SymbolLocation[] {
    try {
      if (!fs.existsSync(filePath)) return [];
      const content = fs.readFileSync(filePath, 'utf8');
      const lines = content.split(/\r?\n/);
      const targetLine = lines[line - 1] ?? '';
      const word = this.extractWordAt(targetLine, character);
      if (!word) return [];

      const refs: SymbolLocation[] = [];
      const pattern = new RegExp(`\\b${word}\\b`);
      for (let i = 0; i < lines.length; i++) {
        const curLine = lines[i];
        if (curLine !== undefined) {
          const idx = curLine.search(pattern);
          if (idx !== -1) {
            refs.push({
              filePath,
              range: {
                start: { line: i + 1, character: idx },
                end: { line: i + 1, character: idx + word.length },
              },
              previewSnippet: curLine.trim(),
            });
            if (refs.length >= 20) break;
          }
        }
      }
      return refs;
    } catch {
      return [];
    }
  }

  private extractWordAt(line: string, char: number): string {
    const col = Math.max(0, Math.min(char, line.length - 1));
    const isWordChar = (c: string) => /[A-Za-z0-9_$]/.test(c);
    const targetChar = line[col];
    if (!targetChar || !isWordChar(targetChar)) return '';

    let start = col;
    while (start > 0) {
      const prevChar = line[start - 1];
      if (prevChar && isWordChar(prevChar)) {
        start--;
      } else {
        break;
      }
    }
    let end = col;
    while (end < line.length - 1) {
      const nextChar = line[end + 1];
      if (nextChar && isWordChar(nextChar)) {
        end++;
      } else {
        break;
      }
    }
    return line.slice(start, end + 1);
  }
}
