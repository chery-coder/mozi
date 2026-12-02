import * as fs from 'node:fs';
import * as path from 'node:path';
import type { CodeOutlineResult, ILspService, SymbolLocation } from '@mozi/shared';
import { LspClient } from './lsp-client.js';
import { extractOutline } from './outline.js';

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.next', 'coverage', '.turbo', 'release']);
const MAX_SCAN_FILES = 200;
const MAX_FILE_BYTES = 256 * 1024;

export interface CodeIntelServiceOptions {
  /** 是否在首次查询某语言时自动尝试惰性拉起对应 LSP 服务器（默认 true）。 */
  autoStartLsp?: boolean;
}

export class CodeIntelService implements ILspService {
  private readonly clients = new Map<string, LspClient>();
  private readonly attemptedLanguages = new Set<string>();
  private readonly autoStartLsp: boolean;

  constructor(
    private readonly workspaceRoot: string,
    opts?: CodeIntelServiceOptions,
  ) {
    this.autoStartLsp = opts?.autoStartLsp ?? true;
  }

  public get root(): string {
    return this.workspaceRoot;
  }

  public isServerActive(language: string): boolean {
    return this.clients.get(language)?.isAlive() ?? false;
  }

  public getStartedLanguages(): string[] {
    return [...this.clients.entries()].filter(([, c]) => c.isAlive()).map(([lang]) => lang);
  }

  public async startServer(language: string, rootDir: string = this.workspaceRoot): Promise<boolean> {
    const existing = this.clients.get(language);
    if (existing?.isAlive()) {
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

    this.attemptedLanguages.add(language);
    const client = new LspClient(command, args, rootDir);
    const ok = await client.start();
    if (ok) {
      this.clients.set(language, client);
      return true;
    }
    return false;
  }

  private async ensureClientForFile(filePath: string): Promise<LspClient | undefined> {
    const lang = this.languageForFile(filePath);
    if (!lang) return undefined;
    const existing = this.clients.get(lang);
    if (existing?.isAlive()) return existing;
    if (this.autoStartLsp && !this.attemptedLanguages.has(lang)) {
      await this.startServer(lang, this.workspaceRoot);
      return this.clients.get(lang);
    }
    return undefined;
  }

  public async getDefinition(file: string, line: number, character: number): Promise<SymbolLocation[]> {
    const fullPath = path.isAbsolute(file) ? file : path.join(this.workspaceRoot, file);
    const client = await this.ensureClientForFile(fullPath);
    if (client && client.isAlive()) {
      const res = await client.getDefinition(fullPath, line, character);
      if (res.length > 0) return res;
    }

    // 启发式源码回退探针（先同文件，再跨工作区同语言源码）
    return this.heuristicFindDefinition(fullPath, line, character);
  }

  public async getReferences(file: string, line: number, character: number): Promise<SymbolLocation[]> {
    const fullPath = path.isAbsolute(file) ? file : path.join(this.workspaceRoot, file);
    const client = await this.ensureClientForFile(fullPath);
    if (client && client.isAlive()) {
      const res = await client.getReferences(fullPath, line, character);
      if (res.length > 0) return res;
    }

    return this.heuristicFindReferences(fullPath, line, character);
  }

  public async getHover(file: string, line: number, character: number): Promise<string | null> {
    const fullPath = path.isAbsolute(file) ? file : path.join(this.workspaceRoot, file);
    const client = await this.ensureClientForFile(fullPath);
    if (client && client.isAlive()) {
      const res = await client.getHover(fullPath, line, character);
      if (res) return res;
    }

    // 启发式读取当前行及上方 JSDoc / 注释签名
    try {
      if (!fs.existsSync(fullPath)) return null;
      const content = fs.readFileSync(fullPath, 'utf8');
      const lines = content.split(/\r?\n/);
      const targetLine = lines[line - 1];
      if (!targetLine) return null;
      const docLines: string[] = [];
      for (let i = line - 2; i >= Math.max(0, line - 8); i--) {
        const prev = lines[i]?.trim() ?? '';
        if (prev.startsWith('*') || prev.startsWith('/**') || prev.startsWith('//') || prev.startsWith('#')) {
          docLines.unshift(prev);
        } else {
          break;
        }
      }
      const ext = path.extname(fullPath).replace('.', '');
      const header = docLines.length ? `${docLines.join('\n')}\n` : '';
      return `${header}\`\`\`${ext}\n${targetLine.trim()}\n\`\`\``;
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
    this.attemptedLanguages.clear();
  }

  private languageForFile(filePath: string): string | undefined {
    const ext = path.extname(filePath).toLowerCase();
    if (ext === '.ts' || ext === '.tsx' || ext === '.js' || ext === '.jsx' || ext === '.mts' || ext === '.mjs') {
      return 'typescript';
    }
    if (ext === '.py') return 'python';
    if (ext === '.go') return 'go';
    if (ext === '.rs') return 'rust';
    return undefined;
  }

  private collectWorkspaceSourceFiles(extFilter: Set<string>): string[] {
    const out: string[] = [];
    const walk = (dir: string): void => {
      if (out.length >= MAX_SCAN_FILES) return;
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const ent of entries) {
        if (out.length >= MAX_SCAN_FILES) return;
        if (ent.isDirectory()) {
          if (SKIP_DIRS.has(ent.name)) continue;
          walk(path.join(dir, ent.name));
        } else if (ent.isFile() && extFilter.has(path.extname(ent.name).toLowerCase())) {
          const full = path.join(dir, ent.name);
          try {
            if (fs.statSync(full).size <= MAX_FILE_BYTES) out.push(full);
          } catch {
            // ignore
          }
        }
      }
    };
    if (fs.existsSync(this.workspaceRoot)) walk(this.workspaceRoot);
    return out;
  }

  private siblingExtensions(filePath: string): Set<string> {
    const ext = path.extname(filePath).toLowerCase();
    if (['.ts', '.tsx', '.js', '.jsx', '.mts', '.mjs', '.cts', '.cjs'].includes(ext)) {
      return new Set(['.ts', '.tsx', '.js', '.jsx', '.mts', '.mjs']);
    }
    return new Set([ext]);
  }

  private heuristicFindDefinition(filePath: string, line: number, character: number): SymbolLocation[] {
    try {
      if (!fs.existsSync(filePath)) return [];
      const content = fs.readFileSync(filePath, 'utf8');
      const lines = content.split(/\r?\n/);
      const targetLine = lines[line - 1] ?? '';
      const word = this.extractWordAt(targetLine, character);
      if (!word) return [];

      const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const pattern = new RegExp(
        `(?:export\\s+)?(?:default\\s+)?(?:async\\s+)?(?:function|class|interface|type|enum|const|let|var|def|func|struct|trait|fn)\\s+${escaped}\\b`,
      );

      const scanFile = (fp: string, fileLines: string[]): SymbolLocation[] => {
        const hits: SymbolLocation[] = [];
        for (let i = 0; i < fileLines.length; i++) {
          const curLine = fileLines[i];
          if (curLine !== undefined && pattern.test(curLine)) {
            const idx = curLine.indexOf(word);
            hits.push({
              filePath: fp,
              range: {
                start: { line: i + 1, character: Math.max(0, idx) },
                end: { line: i + 1, character: Math.max(0, idx) + word.length },
              },
              previewSnippet: curLine.trim(),
            });
          }
        }
        return hits;
      };

      const localHits = scanFile(filePath, lines);
      if (localHits.length > 0) return localHits;

      // 跨文件定义查找
      const files = this.collectWorkspaceSourceFiles(this.siblingExtensions(filePath));
      const crossHits: SymbolLocation[] = [];
      for (const fp of files) {
        if (path.resolve(fp) === path.resolve(filePath)) continue;
        try {
          const src = fs.readFileSync(fp, 'utf8');
          if (!src.includes(word)) continue;
          const found = scanFile(fp, src.split(/\r?\n/));
          crossHits.push(...found);
          if (crossHits.length >= 10) break;
        } catch {
          // ignore
        }
      }
      return crossHits;
    } catch {
      return [];
    }
  }

  private heuristicFindReferences(filePath: string, line: number, character: number): SymbolLocation[] {
    try {
      if (!fs.existsSync(filePath)) return [];
      const content = fs.readFileSync(filePath, 'utf8');
      const lines = content.split(/\r?\n/);
      const targetLine = lines[line - 1] ?? '';
      const word = this.extractWordAt(targetLine, character);
      if (!word) return [];

      const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`\\b${escaped}\\b`, 'g');
      const results: SymbolLocation[] = [];

      const scanOne = (fp: string, fileLines: string[]): void => {
        for (let i = 0; i < fileLines.length; i++) {
          const curLine = fileLines[i] ?? '';
          regex.lastIndex = 0;
          let m: RegExpExecArray | null;
          while ((m = regex.exec(curLine)) !== null) {
            results.push({
              filePath: fp,
              range: {
                start: { line: i + 1, character: m.index },
                end: { line: i + 1, character: m.index + word.length },
              },
              previewSnippet: curLine.trim(),
            });
            if (results.length >= 100) return;
          }
        }
      };

      scanOne(filePath, lines);
      const files = this.collectWorkspaceSourceFiles(this.siblingExtensions(filePath));
      for (const fp of files) {
        if (results.length >= 100) break;
        if (path.resolve(fp) === path.resolve(filePath)) continue;
        try {
          const src = fs.readFileSync(fp, 'utf8');
          if (!src.includes(word)) continue;
          scanOne(fp, src.split(/\r?\n/));
        } catch {
          // ignore
        }
      }
      return results;
    } catch {
      return [];
    }
  }

  private extractWordAt(line: string, character: number): string {
    const safeChar = Math.max(0, Math.min(character, Math.max(0, line.length - 1)));
    let start = safeChar;
    let end = safeChar;
    while (start > 0 && /[A-Za-z0-9_$]/.test(line[start - 1] ?? '')) {
      start--;
    }
    while (end < line.length && /[A-Za-z0-9_$]/.test(line[end] ?? '')) {
      end++;
    }
    return line.slice(start, end).trim();
  }
}
