import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { Command } from 'commander';

export interface BenchmarkTaskReport {
  id: string;
  level: string;
  passed: boolean;
  durationMs?: number;
  steps?: number;
  tokens?: number;
}

export interface BenchmarkReport {
  mode?: string;
  total: number;
  passed: number;
  passRate: number;
  tasks: BenchmarkTaskReport[];
}

export interface RegressionComparison {
  baselinePassRate: number;
  currentPassRate: number;
  deltaPassRate: number;
  regressedTasks: string[];
  improvedTasks: string[];
  hasRegression: boolean;
}

export function normalizeReport(raw: Record<string, unknown>): BenchmarkReport {
  const resultsArr = Array.isArray(raw.results)
    ? (raw.results as Array<Record<string, unknown>>)
    : Array.isArray(raw.tasks)
      ? (raw.tasks as Array<Record<string, unknown>>)
      : [];
  const tasks: BenchmarkTaskReport[] = resultsArr.map((r) => ({
    id: String(r.id ?? ''),
    level: String(r.level ?? ''),
    passed: Boolean(r.passed ?? r.ok),
    ...(typeof r.durationMs === 'number' ? { durationMs: r.durationMs } : {}),
    ...(typeof r.steps === 'number' ? { steps: r.steps } : {}),
  }));
  const total = tasks.length;
  const passed = tasks.filter((t) => t.passed).length;
  return {
    mode: typeof raw.mode === 'string' ? raw.mode : undefined,
    total,
    passed,
    passRate: total > 0 ? passed / total : 1,
    tasks,
  };
}

export function compareBenchmarkReports(
  baseline: BenchmarkReport,
  current: BenchmarkReport,
): RegressionComparison {
  const baseMap = new Map(baseline.tasks.map((t) => [t.id, t.passed]));
  const regressedTasks: string[] = [];
  const improvedTasks: string[] = [];

  for (const cur of current.tasks) {
    const prev = baseMap.get(cur.id);
    if (prev === true && !cur.passed) regressedTasks.push(cur.id);
    if (prev === false && cur.passed) improvedTasks.push(cur.id);
  }

  return {
    baselinePassRate: baseline.passRate,
    currentPassRate: current.passRate,
    deltaPassRate: current.passRate - baseline.passRate,
    regressedTasks,
    improvedTasks,
    hasRegression: regressedTasks.length > 0 || current.passRate < baseline.passRate,
  };
}

function findLatestReportFile(resultsDir: string): string | null {
  if (!fs.existsSync(resultsDir)) return null;
  const files = fs
    .readdirSync(resultsDir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => ({ name: f, full: path.join(resultsDir, f), mtime: fs.statSync(path.join(resultsDir, f)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);
  return files[0]?.full ?? null;
}

export function registerEvalCommands(program: Command): void {
  program
    .command('eval')
    .description('运行 Mozi Benchmark 评测集，支持 smoke/live 模式与历史基线回归比对')
    .option('--mode <mode>', '评测模式: smoke | live', 'smoke')
    .option('--level <level>', '仅运行指定难度级别: L1 | L2 | L3 | L4')
    .option('--task <id>', '仅运行指定任务 ID')
    .option('--bench-dir <dir>', 'benchmark 目录路径', path.resolve(process.cwd(), 'benchmark'))
    .option('--compare <file>', '与指定历史 JSON 报告做回归门禁比对')
    .action(
      (opts: {
        mode: string;
        level?: string;
        task?: string;
        benchDir: string;
        compare?: string;
      }) => {
        const runnerPath = path.join(opts.benchDir, 'runner', 'run.mjs');
        if (!fs.existsSync(runnerPath)) {
          console.error(`[mozi eval] 未找到评测运行器: ${runnerPath}`);
          process.exitCode = 1;
          return;
        }
        const args = [runnerPath, '--mode', opts.mode];
        if (opts.level) args.push('--level', opts.level);
        if (opts.task) args.push('--task', opts.task);

        const proc = spawnSync(process.execPath, args, {
          cwd: opts.benchDir,
          stdio: 'inherit',
          encoding: 'utf8',
        });
        if (proc.status !== 0) {
          process.exitCode = proc.status ?? 1;
          return;
        }

        const latest = findLatestReportFile(path.join(opts.benchDir, 'results'));
        if (!latest) return;
        const current = normalizeReport(JSON.parse(fs.readFileSync(latest, 'utf8')) as Record<string, unknown>);
        console.log(
          `\n[mozi eval] 最新结果: ${current.passed}/${current.total} (${Math.round(current.passRate * 100)}%) — ${latest}`,
        );

        if (opts.compare) {
          if (!fs.existsSync(opts.compare)) {
            console.error(`[mozi eval] 基线文件不存在: ${opts.compare}`);
            process.exitCode = 1;
            return;
          }
          const baseline = normalizeReport(
            JSON.parse(fs.readFileSync(opts.compare, 'utf8')) as Record<string, unknown>,
          );
          const diff = compareBenchmarkReports(baseline, current);
          console.log(
            `[mozi eval] 基线对比: ${Math.round(diff.baselinePassRate * 100)}% -> ${Math.round(diff.currentPassRate * 100)}% (regressed=${diff.regressedTasks.length}, improved=${diff.improvedTasks.length})`,
          );
          if (diff.hasRegression) {
            console.error(`[mozi eval] 检测到回归任务: ${diff.regressedTasks.join(', ') || '总体通过率下降'}`);
            process.exitCode = 2;
          }
        }
      },
    );
}
