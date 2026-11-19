import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const appDir = path.resolve('release-assets', 'cloud-builds', 'ios-extracted', 'apps', 'mobile', 'ios', 'build', 'Mozi.xcarchive', 'Products', 'Applications', 'Mozi.app');
const buildDir = path.resolve('release-assets', 'cloud-builds');
const payloadDir = path.join(buildDir, 'Payload');
const ipaPath = path.join(buildDir, 'Mozi-v0.1.0-ios.ipa');

if (!fs.existsSync(appDir)) {
  console.error('Mozi.app not found at:', appDir);
  process.exit(1);
}

if (fs.existsSync(payloadDir)) fs.rmSync(payloadDir, { recursive: true, force: true });
fs.mkdirSync(payloadDir, { recursive: true });

fs.cpSync(appDir, path.join(payloadDir, 'Mozi.app'), { recursive: true });

if (fs.existsSync(ipaPath)) fs.rmSync(ipaPath, { force: true });

// Use system tar or 7z to create zip
execFileSync('tar.exe', ['-a', '-cf', ipaPath, 'Payload'], { cwd: buildDir });

fs.rmSync(payloadDir, { recursive: true, force: true });

const stat = fs.statSync(ipaPath);
console.log(`✅ Successfully generated Mozi-v0.1.0-ios.ipa: ${(stat.size / 1024 / 1024).toFixed(2)} MB`);
