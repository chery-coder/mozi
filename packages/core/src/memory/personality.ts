/**
 * Personality & Memory Store: 支持 Friendly, Pragmatic, None 个性模式与记忆点持久化
 */

export type PersonalityStyle = 'friendly' | 'pragmatic' | 'none';

export interface MemoryItem {
  id: string;
  category: 'preference' | 'workflow' | 'fact' | 'rule';
  content: string;
  createdAt: string;
}

export class PersonalityMemoryStore {
  private currentStyle: PersonalityStyle = 'pragmatic';
  private memories: Map<string, MemoryItem> = new Map();

  public setPersonality(style: PersonalityStyle): void {
    this.currentStyle = style;
  }

  public getPersonality(): PersonalityStyle {
    return this.currentStyle;
  }

  public getSystemPromptAddon(): string {
    switch (this.currentStyle) {
      case 'friendly':
        return '【沟通风格: Friendly】语气热情友好、贴心解答，注重鼓励与详尽解释。';
      case 'pragmatic':
        return '【沟通风格: Pragmatic】简洁高效、直奔主题，优先提供准确的代码与步骤。';
      case 'none':
      default:
        return '';
    }
  }

  public addMemory(category: MemoryItem['category'], content: string): MemoryItem {
    const item: MemoryItem = {
      id: `mem_${Math.random().toString(36).slice(2, 10)}`,
      category,
      content,
      createdAt: new Date().toISOString(),
    };
    this.memories.set(item.id, item);
    return item;
  }

  public removeMemory(id: string): boolean {
    return this.memories.delete(id);
  }

  public listMemories(): MemoryItem[] {
    return Array.from(this.memories.values());
  }

  public clearAllMemories(): void {
    this.memories.clear();
  }
}
