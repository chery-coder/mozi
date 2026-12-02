import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { initSkillScaffold, loadMcpConfig, saveMcpConfig } from '../commands-extra.js';
import { compareBenchmarkReports, normalizeReport } from '../eval.js';

const tempDirs: string[] = [];
function makeTmp(prefix: string): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(d);
  return d;
}

afterEach(() => {
  while (tempDirs.length) {
    const d = tempDirs.pop();
    if (d) fs.rmSync(d, { recursive: true, force: true });
  }
});

describe('Phase 4 & 5 CLI: eval regression, skill scaffold, and MCP config', () => {
  it('detects benchmark pass-rate regressions and improvements accurately', () => {
    const base = normalizeReport({
      results: [
        { id: 't1', level: 'L1', passed: true },
        { id: 't2', level: 'L2', passed: false },
      ],
    });
    const regressed = normalizeReport({
      results: [
        { id: 't1', level: 'L1', passed: false },
        { id: 't2', level: 'L2', passed: true },
      ],
    });
    const cmp = compareBenchmarkReports(base, regressed);
    expect(cmp.hasRegression).toBe(true);
    expect(cmp.regressedTasks).toEqual(['t1']);
    expect(cmp.improvedTasks).toEqual(['t2']);
  });

  it('scaffolds SKILL.md and persists MCP server config', () => {
    const ws = makeTmp('mozi-cli-extra-');
    const skillPath = initSkillScaffold(ws, 'release-guard');
    expect(fs.existsSync(skillPath)).toBe(true);
    expect(fs.readFileSync(skillPath, 'utf8')).toContain('id: release-guard');

    const mcpFile = path.join(ws, 'mcp.json');
    saveMcpConfig([{ id: 'github', command: 'npx', args: ['-y', '@mcp/github'], enabled: true }], mcpFile);
    const loaded = loadMcpConfig(mcpFile);
    expect(loaded).toHaveLength(1);
    expect(loaded[0]?.id).toBe('github');
  });
});
