import type { CanvasDocument, CanvasHistoryEntry } from '@mozi/shared';

export class CanvasService {
  private documents = new Map<string, CanvasDocument>();

  public get(sessionId: string): CanvasDocument | null {
    return this.documents.get(sessionId) || null;
  }

  public update(sessionId: string, newContent: string, patchDescription = 'User Edit'): CanvasDocument {
    const existing = this.documents.get(sessionId);
    const now = Date.now();

    if (!existing) {
      const doc: CanvasDocument = {
        id: `canvas_${Date.now()}`,
        sessionId,
        title: 'Untitled Canvas',
        language: 'typescript',
        content: newContent,
        version: 1,
        history: [
          {
            version: 1,
            timestamp: now,
            content: newContent,
            patchDescription: 'Initial draft',
          },
        ],
      };
      this.documents.set(sessionId, doc);
      return doc;
    }

    const nextVer = existing.version + 1;
    const historyEntry: CanvasHistoryEntry = {
      version: nextVer,
      timestamp: now,
      content: newContent,
      patchDescription,
    };

    existing.content = newContent;
    existing.version = nextVer;
    existing.history.push(historyEntry);

    // 最多保留 50 个历史版本
    if (existing.history.length > 50) {
      existing.history.shift();
    }

    return existing;
  }
}
