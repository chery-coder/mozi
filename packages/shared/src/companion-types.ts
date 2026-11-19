export interface ActiveAppContext {
  appName: 'VS Code' | 'Cursor' | 'Xcode' | 'Terminal' | 'iTerm2' | 'Unknown';
  windowTitle: string;
  activeFilePath?: string;
  selectedText?: string;
  cursorPosition?: { line: number; character: number };
  capturedAt: number;
}

export interface CanvasHistoryEntry {
  version: number;
  timestamp: number;
  content: string;
  patchDescription: string;
}

export interface CanvasDocument {
  id: string;
  sessionId: string;
  title: string;
  language: string;
  content: string;
  version: number;
  history: CanvasHistoryEntry[];
}

export interface VoiceStreamEvent {
  type: 'speech_started' | 'speech_stopped' | 'transcript_partial' | 'audio_chunk';
  audioBase64?: string;
  text?: string;
  isFinal?: boolean;
}
