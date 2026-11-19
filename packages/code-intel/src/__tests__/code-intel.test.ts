import { describe, it, expect } from 'vitest';
import * as path from 'node:path';
import * as fs from 'node:fs';
import { extractOutline } from '../outline.js';
import { CodeIntelService } from '../service.js';

describe('Code Intelligence & Outline', () => {
  it('extracts TypeScript/JavaScript symbols outline accurately', () => {
    const code = `
export interface UserConfig {
  id: string;
  name: string;
}

export class AgentService {
  constructor() {}
  public async run() {}
}

export function createService(cfg: UserConfig): AgentService {
  return new AgentService();
}

const helperFn = () => {
  return 42;
};
`;

    const res = extractOutline(code, 'src/agent.ts');
    expect(res.language).toBe('typescript');
    expect(res.outline.length).toBeGreaterThanOrEqual(3);

    const names = res.outline.map((o) => o.name);
    expect(names).toContain('UserConfig');
    expect(names).toContain('AgentService');
    expect(names).toContain('createService');

    expect(res.compactText).toContain('interface UserConfig');
    expect(res.compactText).toContain('class AgentService');
  });

  it('extracts Python symbols outline accurately', () => {
    const code = `
class NeuralNetwork:
    def __init__(self):
        pass

    def forward(self, x):
        return x

def train_model(epochs=10):
    pass
`;

    const res = extractOutline(code, 'ml/model.py');
    expect(res.language).toBe('python');
    const names = res.outline.map((o) => o.name);
    expect(names).toContain('NeuralNetwork');
    expect(names).toContain('train_model');
  });

  it('CodeIntelService provides heuristic definition & hover fallback', async () => {
    const tmpFile = path.join(process.cwd(), '.temp_code_intel_test.ts');
    fs.writeFileSync(
      tmpFile,
      `export interface TestOptions {\n  verbose: boolean;\n}\n\nexport function runTest(opt: TestOptions) {\n  return opt.verbose;\n}\n`
    );

    try {
      const service = new CodeIntelService(process.cwd());
      const defs = await service.getDefinition(tmpFile, 5, 32); // click on TestOptions
      expect(defs.length).toBeGreaterThanOrEqual(1);
      expect(defs[0].previewSnippet).toContain('interface TestOptions');

      const hover = await service.getHover(tmpFile, 5, 10);
      expect(hover).not.toBeNull();
      expect(hover).toContain('runTest');

      const outline = await service.getOutline(tmpFile);
      expect(outline.outline.length).toBe(2);

      await service.dispose();
    } finally {
      if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
    }
  });
});
