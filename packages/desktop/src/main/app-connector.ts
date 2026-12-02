import { execFile, execSync } from 'node:child_process';
import { promisify } from 'node:util';
import { DaemonClient } from '@mozi/protocol';
import type { ActiveAppContext } from '@mozi/shared';

const execFileAsync = promisify(execFile);

function classifyApp(rawName: string): ActiveAppContext['appName'] {
  const lower = rawName.toLowerCase();
  if (lower.includes('cursor')) return 'Cursor';
  if (lower.includes('code')) return 'VS Code';
  if (lower.includes('xcode')) return 'Xcode';
  if (lower.includes('iterm')) return 'iTerm2';
  if (lower.includes('terminal') || lower.includes('cmd') || lower.includes('powershell') || lower.includes('wt')) {
    return 'Terminal';
  }
  return 'Unknown';
}

export class AppConnector {
  /**
   * 异步高精度前台应用探测（不阻塞 Electron 主进程事件循环）：
   * 优先查询本地 Mozi Daemon 中由 VS Code / Cursor 扩展上报的真实文件与选区上下文；
   * 若无活跃 IDE 上下文，平滑回退到 OS 前台窗口异步探测。
   */
  public static async getActiveAppAsync(opts?: {
    daemonStateFile?: string;
    preferDaemon?: boolean;
  }): Promise<ActiveAppContext> {
    const timestamp = Date.now();

    if (opts?.preferDaemon !== false) {
      try {
        const client = new DaemonClient({
          stateFile: opts?.daemonStateFile,
          timeoutMs: 600,
        });
        const ide = await client.getIdeContext();
        if (ide && timestamp - ide.updatedAt < 120_000) {
          const appName =
            ide.ideName === 'VS Code' ||
            ide.ideName === 'Cursor' ||
            ide.ideName === 'Xcode' ||
            ide.ideName === 'Terminal'
              ? ide.ideName
              : 'Unknown';
          return {
            appName,
            windowTitle: ide.activeFilePath
              ? `${ide.ideName} - ${ide.activeFilePath.split(/[\\/]/).pop()}`
              : ide.ideName,
            ...(ide.activeFilePath ? { activeFilePath: ide.activeFilePath } : {}),
            ...(ide.selectedText ? { selectedText: ide.selectedText } : {}),
            ...(ide.selectionRange
              ? {
                  cursorPosition: {
                    line: ide.selectionRange.startLine,
                    character: ide.selectionRange.startCharacter,
                  },
                }
              : {}),
            capturedAt: ide.updatedAt,
          };
        }
      } catch {
        // 守护进程未启动时静默回退 OS 探测
      }
    }

    try {
      if (process.platform === 'win32') {
        const psScript =
          "(Get-Process | Where-Object { $_.MainWindowHandle -eq (Add-Type -MemberDefinition '[DllImport(\"user32.dll\")] public static extern IntPtr GetForegroundWindow();' -Name 'W32' -Namespace 'Win' -PassThru)::GetForegroundWindow() } | Select-Object -First 1 ProcessName, MainWindowTitle) | ConvertTo-Json -Compress";
        const { stdout } = await execFileAsync(
          'powershell',
          ['-NoProfile', '-Command', psScript],
          { encoding: 'utf8', timeout: 1500 },
        );
        const trimmed = stdout.trim();
        if (trimmed) {
          const parsed = JSON.parse(trimmed) as { ProcessName?: string; MainWindowTitle?: string };
          return {
            appName: classifyApp(parsed.ProcessName || ''),
            windowTitle: parsed.MainWindowTitle || parsed.ProcessName || '',
            capturedAt: timestamp,
          };
        }
      } else if (process.platform === 'darwin') {
        const { stdout } = await execFileAsync(
          'osascript',
          ['-e', 'tell application "System Events" to get name of first application process whose frontmost is true'],
          { encoding: 'utf8', timeout: 1500 },
        );
        const raw = stdout.trim();
        if (raw) {
          return {
            appName: classifyApp(raw),
            windowTitle: raw,
            capturedAt: timestamp,
          };
        }
      }
    } catch {
      // 容错回退
    }

    return {
      appName: 'Unknown',
      windowTitle: 'Default Workspace',
      capturedAt: timestamp,
    };
  }

  /** 同步兼容入口（保留给旧同步调用方与单测）。 */
  public static getActiveApp(): ActiveAppContext {
    const timestamp = Date.now();
    try {
      if (process.platform === 'win32') {
        const cmd = `powershell -NoProfile -Command "(Get-Process | Where-Object { $_.MainWindowHandle -eq (Add-Type -MemberDefinition '[DllImport(\\"user32.dll\\")] public static extern IntPtr GetForegroundWindow();' -Name 'W32' -Namespace 'Win' -PassThru)::GetForegroundWindow() } | Select-Object -First 1 ProcessName, MainWindowTitle) | ConvertTo-Json -Compress"`;
        const stdout = execSync(cmd, { encoding: 'utf8', timeout: 1500 }).trim();
        if (stdout) {
          const parsed = JSON.parse(stdout) as { ProcessName?: string; MainWindowTitle?: string };
          return {
            appName: classifyApp(parsed.ProcessName || ''),
            windowTitle: parsed.MainWindowTitle || '',
            capturedAt: timestamp,
          };
        }
      } else if (process.platform === 'darwin') {
        const script = `osascript -e 'tell application "System Events" to get name of first application process whose frontmost is true'`;
        const appNameRaw = execSync(script, { encoding: 'utf8', timeout: 1500 }).trim();
        return {
          appName: classifyApp(appNameRaw),
          windowTitle: appNameRaw,
          capturedAt: timestamp,
        };
      }
    } catch {
      // 容错回退
    }

    return {
      appName: 'Unknown',
      windowTitle: 'Default Workspace',
      capturedAt: timestamp,
    };
  }
}
