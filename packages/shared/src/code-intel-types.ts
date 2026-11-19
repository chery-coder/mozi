export interface SymbolLocation {
  filePath: string;
  range: {
    start: { line: number; character: number };
    end: { line: number; character: number };
  };
  previewSnippet?: string;
}

export type SymbolKind = 'function' | 'method' | 'class' | 'interface' | 'variable' | 'type' | 'module';

export interface SymbolOutlineItem {
  name: string;
  kind: SymbolKind;
  signature: string;
  exported: boolean;
  children?: SymbolOutlineItem[];
  range: { startLine: number; endLine: number };
}

export interface CodeOutlineResult {
  filePath: string;
  language: string;
  outline: SymbolOutlineItem[];
  compactText: string;
}

export interface ILspService {
  startServer(language: string, rootDir: string): Promise<boolean>;
  getDefinition(file: string, line: number, character: number): Promise<SymbolLocation[]>;
  getReferences(file: string, line: number, character: number): Promise<SymbolLocation[]>;
  getHover(file: string, line: number, character: number): Promise<string | null>;
  getOutline(file: string, content?: string): Promise<CodeOutlineResult>;
  dispose(): Promise<void>;
}
