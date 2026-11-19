import { execSync } from 'node:child_process';
import type { ActiveAppContext } from '@mozi/shared';

export class AppConnector {
  public static getActiveApp(): ActiveAppContext {
    const timestamp = Date.now();
    try {
      if (process.platform === 'win32') {
        // Windows 平台通过 PowerShell 快速获取当前前台激活窗口标题与进程名
        const cmd = `powershell -NoProfile -Command "(Get-Process | Where-Object { $_.MainWindowHandle -eq (Add-Type -MemberDefinition '[DllImport(\\"user32.dll\\")] public static extern IntPtr GetForegroundWindow();' -Name 'W32' -Namespace 'Win' -PassThru)::GetForegroundWindow() } | Select-Object -First 1 ProcessName, MainWindowTitle) | ConvertTo-Json -Compress"`;
        const stdout = execSync(cmd, { encoding: 'utf8', timeout: 1500 }).trim();
        if (stdout) {
          const parsed = JSON.parse(stdout);
          const title = parsed.MainWindowTitle || '';
          const pName = (parsed.ProcessName || '').toLowerCase();

          let appName: ActiveAppContext['appName'] = 'Unknown';
          if (pName.includes('code')) appName = 'VS Code';
          else if (pName.includes('cursor')) appName = 'Cursor';
          else if (pName.includes('terminal') || pName.includes('cmd') || pName.includes('powershell')) appName = 'Terminal';

          return {
            appName,
            windowTitle: title,
            capturedAt: timestamp,
          };
        }
      } else if (process.platform === 'darwin') {
        // macOS 平台通过 osascript 获取
        const script = `osascript -e 'tell application "System Events" to get name of first application process whose frontmost is true'`;
        const appNameRaw = execSync(script, { encoding: 'utf8', timeout: 1500 }).trim();
        let appName: ActiveAppContext['appName'] = 'Unknown';
        if (appNameRaw.includes('Code')) appName = 'VS Code';
        else if (appNameRaw.includes('Cursor')) appName = 'Cursor';
        else if (appNameRaw.includes('Xcode')) appName = 'Xcode';
        else if (appNameRaw.includes('Terminal') || appNameRaw.includes('iTerm')) appName = 'Terminal';

        return {
          appName,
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
