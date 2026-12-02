import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve('.');
const ROOT_PKG = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const VERSION = ROOT_PKG.version;
const INSTALLER_NAME = `Mozi-Setup-${VERSION}-x64.exe`;
const ASSETS_DIR = path.join(ROOT, 'release-assets');
const CHECKSUMS_DIR = path.join(ASSETS_DIR, 'checksums');

fs.rmSync(ASSETS_DIR, { recursive: true, force: true });
fs.mkdirSync(ASSETS_DIR, { recursive: true });
fs.mkdirSync(CHECKSUMS_DIR, { recursive: true });

function computeSha256(filePath) {
  const fileBuffer = fs.readFileSync(filePath);
  const hash = crypto.createHash('sha256');
  hash.update(fileBuffer);
  return hash.digest('hex');
}

// 1. 复制桌面端安装包
const desktopInstaller = path.join(ROOT, 'packages', 'desktop', 'release', INSTALLER_NAME);
if (!fs.existsSync(desktopInstaller)) {
  throw new Error(`桌面安装包不存在: ${desktopInstaller}`);
}
const targetInstaller = path.join(ASSETS_DIR, INSTALLER_NAME);
fs.copyFileSync(desktopInstaller, targetInstaller);
console.log('✅ 已收纳桌面端安装包:', path.basename(targetInstaller));

// 2. 组装 CLI 独立绿色发布包
const cliDist = path.join(ROOT, 'apps', 'cli', 'dist');
const cliStage = path.join(ROOT, '.build', 'cli-release-stage');
fs.rmSync(cliStage, { recursive: true, force: true });
fs.mkdirSync(cliStage, { recursive: true });

fs.copyFileSync(path.join(cliDist, 'index.cjs'), path.join(cliStage, 'index.cjs'));
fs.cpSync(path.join(cliDist, 'prompts'), path.join(cliStage, 'prompts'), { recursive: true });

// 创建启动引导文件
fs.writeFileSync(
  path.join(cliStage, 'mozi.cmd'),
  `@echo off\r\nnode "%~dp0index.cjs" %*\r\n`,
  'utf8',
);
fs.writeFileSync(
  path.join(cliStage, 'mozi'),
  `#!/usr/bin/env sh\nDIR="$(cd "$(dirname "$0")" && pwd)"\nexec node "$DIR/index.cjs" "$@"\n`,
  { encoding: 'utf8', mode: 0o755 },
);
fs.writeFileSync(
  path.join(cliStage, 'README.md'),
  `# Mozi CLI v${VERSION}\n\n- Windows: 直接运行 \`mozi.cmd\`\n- macOS / Linux: \`./mozi\` (需安装 Node.js >= 20)\n`,
  'utf8',
);

const cliZipName = `mozi-cli-v${VERSION}-all.zip`;
const targetCliZip = path.join(ASSETS_DIR, cliZipName);

// 使用 PowerShell Compress-Archive 进行无依赖标准打包
console.log('📦 正在压缩 CLI 绿色安装包...');
execFileSync('powershell.exe', [
  '-NoProfile',
  '-Command',
  `Compress-Archive -Path '${cliStage}/*' -DestinationPath '${targetCliZip}' -Force`
], { stdio: 'inherit' });
console.log('✅ 已生成 CLI 绿色包:', cliZipName);

// 3. 计算 SHA-256 并生成校验清单
const assets = [INSTALLER_NAME, cliZipName];
const sums = [];

for (const name of assets) {
  const p = path.join(ASSETS_DIR, name);
  const sha = computeSha256(p);
  const sizeMB = (fs.statSync(p).size / 1024 / 1024).toFixed(2);
  console.log(`🔑 ${name} (${sizeMB} MB): ${sha}`);

  // 生成对应的 .sha256 校验文件（格式：<sha256>  <filename>）
  const content = `${sha}  ${name}\n`;
  fs.writeFileSync(path.join(CHECKSUMS_DIR, `${name}.sha256`), content, 'utf8');
  // 在 ASSETS_DIR 根目录也放一份便于直接下载
  fs.writeFileSync(path.join(ASSETS_DIR, `${name}.sha256`), content, 'utf8');

  sums.push(`${sha}  ${name}`);
}

// 汇总 SHA256SUMS.txt
fs.writeFileSync(path.join(ASSETS_DIR, 'SHA256SUMS.txt'), sums.join('\n') + '\n', 'utf8');
fs.writeFileSync(path.join(CHECKSUMS_DIR, 'SHA256SUMS.txt'), sums.join('\n') + '\n', 'utf8');

console.log('\n🎉 所有发布资产与 SHA-256 校验文件准备完毕！');
