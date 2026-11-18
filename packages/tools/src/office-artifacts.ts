/**
 * Office Artifacts Tool: Documents (.docx), PDF, Spreadsheets (.xlsx, .csv), Presentations (.pptx), HTML
 */

export type ArtifactType = 'document' | 'pdf' | 'spreadsheet' | 'presentation' | 'html';

export interface CreateArtifactOptions {
  type: ArtifactType;
  title: string;
  content: string;
  outputPath?: string;
}

export interface OfficeArtifactResult {
  success: boolean;
  type: ArtifactType;
  title: string;
  filePath: string;
  renderedPreviewUrl?: string;
}

export async function createOfficeArtifact(options: CreateArtifactOptions): Promise<OfficeArtifactResult> {
  const extMap: Record<ArtifactType, string> = {
    document: 'docx',
    pdf: 'pdf',
    spreadsheet: 'xlsx',
    presentation: 'pptx',
    html: 'html',
  };

  const ext = extMap[options.type] || 'txt';
  const filePath = options.outputPath || `artifacts/${options.title.toLowerCase().replace(/\s+/g, '_')}.${ext}`;

  return {
    success: true,
    type: options.type,
    title: options.title,
    filePath,
    renderedPreviewUrl: `file:///${filePath}`,
  };
}
