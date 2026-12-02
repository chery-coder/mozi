import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CodeIntelService, extractOutline } from '../index.js';

const tempDirs: string[] = [];
afterEach(() => {
  while (tempDirs.length) {
    const d = tempDirs.pop();
    if (d) fs.rmSync(d, { recursive: true, force: true });
  }
});

describe('Phase 1 Code-Intel AST & Cross-file Resolution', () => {
  it('extracts nested TS class methods, line ranges, and Rust/Python symbols', () => {
    const tsCode = [
      'export class Calculator {',
      '  add(a: number, b: number): number {',
      '    return a + b;',
      '  }',
      '}',
      'export function computeTotal(x: number): number {',
      '  return x * 2;',
      '}',
    ].join('\n');
    const outline = extractOutline(tsCode, 'math.ts');
    const calc = outline.outline.find((i) => i.name === 'Calculator');
    expect(calc).toBeDefined();
    expect(calc?.range.startLine).toBe(1);
    expect(calc?.range.endLine).toBe(5);
    expect(calc?.children?.some((m) => m.name === 'add')).toBe(true);

    const rustOutline = extractOutline(
      'pub struct Engine {\n  id: u32,\n}\npub fn start_engine() {\n  println!("ok");\n}\n',
      'main.rs',
    );
    expect(rustOutline.outline.map((s) => s.name)).toContain('Engine');
    expect(rustOutline.outline.map((s) => s.name)).toContain('start_engine');

    const pyOutline = extractOutline(
      'class Worker:\n    def run(self):\n        return 1\n',
      'worker.py',
    );
    expect(pyOutline.outline[0]?.name).toBe('Worker');
    expect(pyOutline.outline[0]?.children?.[0]?.name).toBe('run');
  });

  it('finds cross-file definitions and references via workspace heuristic fallback', async () => {
    const ws = fs.mkdtempSync(path.join(os.tmpdir(), 'mozi-intel-cross-'));
    tempDirs.push(ws);
    const defFile = path.join(ws, 'math.ts');
    const useFile = path.join(ws, 'app.ts');
    fs.writeFileSync(defFile, 'export function computeTotal(x: number) {\n  return x * 2;\n}\n', 'utf8');
    fs.writeFileSync(useFile, 'const val = computeTotal(21);\n', 'utf8');

    const intel = new CodeIntelService(ws, { autoStartLsp: false });
    const defs = await intel.getDefinition(useFile, 1, 14);
    expect(defs.length).toBeGreaterThan(0);
    expect(path.resolve(defs[0]!.filePath)).toBe(path.resolve(defFile));

    const refs = await intel.getReferences(defFile, 1, 18);
    expect(refs.some((r) => path.resolve(r.filePath) === path.resolve(useFile))).toBe(true);
    await intel.dispose();
  });
});
