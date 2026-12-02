import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { CanvasDocument, CanvasHistoryEntry } from '@mozi/shared';

export interface CanvasServiceOptions {
  /** 画板持久化目录（默认 ~/.mozi/canvas；传 null 可仅内存模式）。 */
  storageDir?: string | null;
}

/**
 * 持久化 Canvas 画板服务：支持多会话、最多 50 轮版本历史落盘与无损版本回退。
 */
export class CanvasService {
  private readonly documents = new Map<string, CanvasDocument>();
  private readonly storageDir: string | null;

  constructor(opts: CanvasServiceOptions = {}) {
    this.storageDir =
      opts.storageDir === null ? null : (opts.storageDir ?? path.join(os.homedir(), '.mozi', 'canvas'));
    if (this.storageDir) {
      fs.mkdirSync(this.storageDir, { recursive: true });
    }
  }

  private filePathFor(sessionId: string): string | null {
    if (!this.storageDir) return null;
    const safe = sessionId.replace(/[^a-zA-Z0-9_-]/g, '_');
    return path.join(this.storageDir, `${safe}.json`);
  }

  private persist(doc: CanvasDocument): void {
    const fp = this.filePathFor(doc.sessionId);
    if (!fp) return;
    try {
      fs.mkdirSync(path.dirname(fp), { recursive: true });
      fs.writeFileSync(fp, JSON.stringify(doc, null, 2), 'utf8');
    } catch {
      // 落盘失败不阻断内存态
    }
  }

  public get(sessionId: string): CanvasDocument | null {
    const cached = this.documents.get(sessionId);
    if (cached) return cached;
    const fp = this.filePathFor(sessionId);
    if (fp && fs.existsSync(fp)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(fp, 'utf8')) as CanvasDocument;
        if (parsed && parsed.sessionId === sessionId) {
          this.documents.set(sessionId, parsed);
          return parsed;
        }
      } catch {
        // ignore corrupted canvas file
      }
    }
    return null;
  }

  public update(
    sessionId: string,
    newContent: string,
    patchDescription = 'User Edit',
    meta?: { title?: string; language?: string },
  ): CanvasDocument {
    const existing = this.get(sessionId);
    const now = Date.now();

    if (!existing) {
      const doc: CanvasDocument = {
        id: `canvas_${Date.now()}`,
        sessionId,
        title: meta?.title || 'Untitled Canvas',
        language: meta?.language || 'typescript',
        content: newContent,
        version: 1,
        history: [
          {
            version: 1,
            timestamp: now,
            content: newContent,
            patchDescription: patchDescription || 'Initial draft',
          },
        ],
      };
      this.documents.set(sessionId, doc);
      this.persist(doc);
      return doc;
    }

    const nextVer = existing.version + 1;
    const historyEntry: CanvasHistoryEntry = {
      version: nextVer,
      timestamp: now,
      content: newContent,
      patchDescription,
    };

    if (meta?.title) existing.title = meta.title;
    if (meta?.language) existing.language = meta.language;
    existing.content = newContent;
    existing.version = nextVer;
    existing.history.push(historyEntry);

    // 最多保留 50 个历史版本
    if (existing.history.length > 50) {
      existing.history.shift();
    }

    this.persist(existing);
    return existing;
  }

  public revert(sessionId: string, version: number): CanvasDocument | null {
    const existing = this.get(sessionId);
    if (!existing) return null;
    const target = existing.history.find((h) => h.version === version);
    if (!target) return null;
    return this.update(sessionId, target.content, `Revert to v${version}`);
  }
}
