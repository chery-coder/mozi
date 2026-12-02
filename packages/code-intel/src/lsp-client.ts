import { spawn, type ChildProcess } from 'node:child_process';
import * as path from 'node:path';
import type { SymbolLocation } from '@mozi/shared';

interface JsonRpcMessage {
  jsonrpc: '2.0';
  id?: number | string;
  method?: string;
  params?: any;
  result?: any;
  error?: any;
}

export class LspClient {
  private process: ChildProcess | null = null;
  private messageId = 1;
  private pendingRequests = new Map<number | string, { resolve: (res: any) => void; reject: (err: any) => void }>();
  private buffer = '';
  private initialized = false;

  constructor(
    private readonly command: string,
    private readonly args: string[],
    private readonly rootDir: string
  ) {}

  public async start(): Promise<boolean> {
    try {
      this.process = spawn(this.command, this.args, {
        cwd: this.rootDir,
        stdio: ['pipe', 'pipe', 'pipe'],
        shell: process.platform === 'win32',
      });

      this.process.stdout?.on('data', (chunk: Buffer) => {
        this.handleData(chunk.toString('utf8'));
      });

      this.process.on('error', (err) => {
        this.process = null;
        this.rejectAllPending(err);
      });
      this.process.on('exit', (code) => {
        this.process = null;
        this.initialized = false;
        this.rejectAllPending(new Error(`LSP process exited early (code=${code ?? 'null'})`));
      });

      // 发送 initialize
      const initResult = await this.sendRequest('initialize', {
        processId: process.pid,
        rootUri: `file://${this.rootDir.replace(/\\/g, '/')}`,
        capabilities: {
          textDocument: {
            definition: { dynamicRegistration: false },
            references: { dynamicRegistration: false },
            hover: { contentFormat: ['markdown', 'plaintext'] },
          },
        },
      });

      this.sendNotification('initialized', {});
      this.initialized = true;
      return !!initResult;
    } catch {
      this.process = null;
      return false;
    }
  }

  public isAlive(): boolean {
    return this.initialized && this.process !== null && !this.process.killed;
  }

  public async getDefinition(filePath: string, line: number, character: number): Promise<SymbolLocation[]> {
    if (!this.isAlive()) return [];
    try {
      const uri = `file://${filePath.replace(/\\/g, '/')}`;
      const res = await this.sendRequest('textDocument/definition', {
        textDocument: { uri },
        position: { line: Math.max(0, line - 1), character },
      });
      return this.normalizeLocations(res);
    } catch {
      return [];
    }
  }

  public async getReferences(filePath: string, line: number, character: number): Promise<SymbolLocation[]> {
    if (!this.isAlive()) return [];
    try {
      const uri = `file://${filePath.replace(/\\/g, '/')}`;
      const res = await this.sendRequest('textDocument/references', {
        textDocument: { uri },
        position: { line: Math.max(0, line - 1), character },
        context: { includeDeclaration: true },
      });
      return this.normalizeLocations(res);
    } catch {
      return [];
    }
  }

  public async getHover(filePath: string, line: number, character: number): Promise<string | null> {
    if (!this.isAlive()) return null;
    try {
      const uri = `file://${filePath.replace(/\\/g, '/')}`;
      const res = await this.sendRequest('textDocument/hover', {
        textDocument: { uri },
        position: { line: Math.max(0, line - 1), character },
      });
      if (!res || !res.contents) return null;
      if (typeof res.contents === 'string') return res.contents;
      if (Array.isArray(res.contents)) {
        return res.contents.map((c: any) => (typeof c === 'string' ? c : c.value || '')).join('\n');
      }
      return res.contents.value || null;
    } catch {
      return null;
    }
  }

  public async dispose(): Promise<void> {
    if (this.process) {
      try {
        await this.sendRequest('shutdown', {});
        this.sendNotification('exit', {});
      } catch {
        // ignore
      }
      this.process.kill();
      this.process = null;
    }
    this.pendingRequests.clear();
  }

  private rejectAllPending(err: Error): void {
    for (const [, p] of this.pendingRequests.entries()) {
      p.reject(err);
    }
    this.pendingRequests.clear();
  }

  private sendRequest(method: string, params: any): Promise<any> {
    const id = this.messageId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingRequests.delete(id);
        reject(new Error(`LSP request ${method} timeout`));
      }, 5000);

      this.pendingRequests.set(id, {
        resolve: (val) => {
          clearTimeout(timer);
          resolve(val);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });

      this.writeMessage({ jsonrpc: '2.0', id, method, params });
    });
  }

  private sendNotification(method: string, params: any): void {
    this.writeMessage({ jsonrpc: '2.0', method, params });
  }

  private writeMessage(msg: JsonRpcMessage): void {
    if (!this.process?.stdin?.writable) return;
    const body = JSON.stringify(msg);
    const header = `Content-Length: ${Buffer.byteLength(body, 'utf8')}\r\n\r\n`;
    this.process.stdin.write(header + body);
  }

  private handleData(data: string): void {
    this.buffer += data;
    while (true) {
      const headerEnd = this.buffer.indexOf('\r\n\r\n');
      if (headerEnd === -1) break;
      const header = this.buffer.substring(0, headerEnd);
      const match = header.match(/Content-Length:\s*(\d+)/i);
      if (!match || match[1] === undefined) {
        this.buffer = this.buffer.substring(headerEnd + 4);
        continue;
      }
      const len = parseInt(match[1], 10);
      const totalLen = headerEnd + 4 + len;
      if (this.buffer.length < totalLen) break;

      const body = this.buffer.substring(headerEnd + 4, totalLen);
      this.buffer = this.buffer.substring(totalLen);

      try {
        const msg = JSON.parse(body);
        if (msg.id !== undefined && this.pendingRequests.has(msg.id)) {
          const handler = this.pendingRequests.get(msg.id)!;
          this.pendingRequests.delete(msg.id);
          if (msg.error) {
            handler.reject(new Error(msg.error.message || 'LSP error'));
          } else {
            handler.resolve(msg.result);
          }
        }
      } catch {
        // ignore parse error
      }
    }
  }

  private normalizeLocations(res: any): SymbolLocation[] {
    if (!res) return [];
    const list = Array.isArray(res) ? res : [res];
    const out: SymbolLocation[] = [];
    for (const item of list) {
      const uri = item.uri || item.targetUri;
      const range = item.range || item.targetSelectionRange || item.targetRange;
      if (!uri || !range) continue;
      const filePath = uri.replace(/^file:\/\/\/?/, '').replace(/\//g, path.sep);
      out.push({
        filePath,
        range: {
          start: { line: range.start.line + 1, character: range.start.character },
          end: { line: range.end.line + 1, character: range.end.character },
        },
      });
    }
    return out;
  }
}
