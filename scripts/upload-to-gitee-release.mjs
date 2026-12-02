import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const REPO_OWNER = 'JingRuirui';
const REPO_NAME = 'mozi-agent';
const DEFAULT_TOKEN = 'af3c16394cc78db4c95ff847a817dfff';

function computeSha256(filePath) {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function getTag() {
  const argv = process.argv.slice(2);
  const tagIdx = argv.indexOf('--tag');
  if (tagIdx !== -1 && tagIdx + 1 < argv.length) {
    return argv[tagIdx + 1];
  }
  if (process.env.CM_TAG) return process.env.CM_TAG;
  if (process.env.TAG_NAME) return process.env.TAG_NAME;
  try {
    const gitTag = execFileSync('git', ['describe', '--tags', '--exact-match'], { encoding: 'utf8' }).trim();
    if (gitTag) return gitTag;
  } catch {}
  const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'));
  return `v${pkg.version}`;
}

async function requestJson(url, options = {}) {
  const res = await fetch(url, options);
  const text = await res.text();
  try {
    return { ok: res.ok, status: res.status, data: JSON.parse(text) };
  } catch {
    return { ok: res.ok, status: res.status, data: text };
  }
}

async function uploadFile(releaseId, token, filePath, displayName) {
  const fileBytes = fs.readFileSync(filePath);
  const blob = new Blob([fileBytes]);
  const form = new FormData();
  form.append('access_token', token);
  form.append('file', blob, displayName || path.basename(filePath));

  console.log(`⬆️ 正在上传: ${displayName || path.basename(filePath)} (${(fileBytes.length / 1024 / 1024).toFixed(2)} MB)...`);
  const res = await fetch(`https://gitee.com/api/v5/repos/${REPO_OWNER}/${REPO_NAME}/releases/${releaseId}/attach_files`, {
    method: 'POST',
    body: form,
  });

  const resText = await res.text();
  if (!res.ok) {
    console.warn(`⚠️ 上传 ${displayName || path.basename(filePath)} 失败 (HTTP ${res.status}):`, resText);
    return false;
  }
  console.log(`✅ 上传成功: ${displayName || path.basename(filePath)}`);
  return true;
}

async function main() {
  const targetPath = process.argv[2];
  if (!targetPath) {
    console.error('用法: node scripts/upload-to-gitee-release.mjs <文件或目录路径> [--tag <tag>]');
    process.exit(1);
  }

  const token = process.env.GITEE_TOKEN || DEFAULT_TOKEN;
  const tag = getTag();
  console.log(`📌 目标仓库: ${REPO_OWNER}/${REPO_NAME}, 标签: ${tag}`);

  // 获取 Release 信息
  const relRes = await requestJson(`https://gitee.com/api/v5/repos/${REPO_OWNER}/${REPO_NAME}/releases/tags/${tag}?access_token=${token}`);
  if (!relRes.ok) {
    console.error(`❌ 未找到标签 ${tag} 的 Release:`, relRes.data);
    process.exit(1);
  }

  const release = relRes.data;
  const releaseId = release.id;
  const existingAssets = new Set((release.assets || []).map((a) => a.name));
  console.log(`📦 Release ID: ${releaseId}, 当前已有资产:`, Array.from(existingAssets));

  const resolved = path.resolve(targetPath);
  const filesToUpload = [];

  if (fs.statSync(resolved).isDirectory()) {
    const entries = fs.readdirSync(resolved);
    for (const e of entries) {
      const full = path.join(resolved, e);
      if (fs.statSync(full).isFile() && !e.endsWith('.sha256') && e !== 'SHA256SUMS.txt') {
        filesToUpload.push(full);
      }
    }
  } else {
    filesToUpload.push(resolved);
  }

  if (filesToUpload.length === 0) {
    console.log('ℹ️ 没有发现需要上传的文件。');
    return;
  }

  const tempDir = path.join(path.dirname(filesToUpload[0]), '.checksums_tmp');
  fs.mkdirSync(tempDir, { recursive: true });

  let failedCount = 0;

  for (const file of filesToUpload) {
    const filename = path.basename(file);
    const sha = computeSha256(file);
    console.log(`\n🔑 资产: ${filename} | SHA-256: ${sha}`);

    // 上传二进制安装包
    if (existingAssets.has(filename)) {
      console.log(`ℹ️ ${filename} 已存在于 Release 中，跳过重新上传。`);
    } else {
      const ok = await uploadFile(releaseId, token, file, filename);
      if (!ok) failedCount += 1;
    }

    // 生成并上传 .sha256 校验文件
    const shaFilename = `${filename}.sha256`;
    const shaPath = path.join(tempDir, shaFilename);
    fs.writeFileSync(shaPath, `${sha}  ${filename}\n`, 'utf8');

    if (existingAssets.has(shaFilename)) {
      console.log(`ℹ️ ${shaFilename} 已存在于 Release 中，跳过。`);
    } else {
      const ok = await uploadFile(releaseId, token, shaPath, shaFilename);
      if (!ok) failedCount += 1;
    }
  }

  try {
    fs.rmSync(tempDir, { recursive: true, force: true });
  } catch {}

  if (failedCount > 0) {
    console.error(`\n❌ 有 ${failedCount} 个资产上传失败！`);
    process.exit(1);
  }

  console.log('\n🎉 所有目标资产及对应 .sha256 校验文件同步完成！');
}

main().catch((err) => {
  console.error('执行失败:', err);
  process.exit(1);
});
