import * as fs from 'node:fs';
import * as path from 'node:path';
import type { AffectedTestOptions } from '@mozi/shared';

export function findAffectedTests(options: AffectedTestOptions): string[] {
  const { changedFiles, workspaceRoot } = options;
  const affected = new Set<string>();

  for (const changed of changedFiles) {
    const ext = path.extname(changed);
    const baseName = path.basename(changed, ext);
    const dir = path.dirname(changed);

    // 如果本身就是测试文件，直接加入
    if (changed.includes('.test.') || changed.includes('.spec.') || changed.startsWith('test/') || changed.startsWith('tests/')) {
      affected.add(changed);
      continue;
    }

    // 寻找同级或 __tests__ 目录下的候选单测
    const candidates = [
      path.join(dir, `${baseName}.test${ext}`),
      path.join(dir, `${baseName}.spec${ext}`),
      path.join(dir, '__tests__', `${baseName}.test${ext}`),
      path.join(dir, '__tests__', `${baseName}.spec${ext}`),
      path.join(dir, '..', '__tests__', `${baseName}.test${ext}`),
      path.join(dir, '..', 'test', `${baseName}.test${ext}`),
    ];

    for (const cand of candidates) {
      const fullCand = path.isAbsolute(cand) ? cand : path.join(workspaceRoot, cand);
      if (fs.existsSync(fullCand)) {
        affected.add(path.relative(workspaceRoot, fullCand).replace(/\\/g, '/'));
      }
    }
  }

  return Array.from(affected);
}
