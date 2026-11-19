import { describe, it, expect } from 'vitest';
import * as path from 'node:path';
import { createBuiltinRegistry } from '../registry.js';
import { codeOutlineTool } from '../code-intel.js';
import { Workspace } from '../workspace.js';

describe('M6 New Builtin Tools', () => {
  it('registers code-intel and test-runner tools in builtin registry', () => {
    const reg = createBuiltinRegistry();
    expect(reg.has('code_outline')).toBe(true);
    expect(reg.has('lsp_definition')).toBe(true);
    expect(reg.has('lsp_references')).toBe(true);
    expect(reg.has('lsp_hover_type')).toBe(true);
    expect(reg.has('run_tests')).toBe(true);
  });

  it('code_outline tool extracts outline successfully', async () => {
    const targetFile = path.join(process.cwd(), 'src/registry.ts');
    const ws = new Workspace(process.cwd());
    const result = await codeOutlineTool.execute(
      { path: targetFile },
      {
        workspace: ws,
        signal: new AbortController().signal,
        sessionId: 'test',
      }
    );
    expect(result.content).toContain('ToolRegistry');
    expect(result.meta).toBeDefined();
  });
});
