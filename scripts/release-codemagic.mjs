import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const CODEMAGIC_TOKEN = process.env.CODEMAGIC_TOKEN || 'NERnhVGcWRnWMj-Egfe-x-M_hRfE1PzwmgmK34lvBVY';
const CODEMAGIC_APP_ID = process.env.CODEMAGIC_APP_ID || '6afe92adb522fee05196af49';
const GITEE_TOKEN = process.env.GITEE_TOKEN || 'af3c16394cc78db4c95ff847a817dfff';
const REPO_OWNER = 'JingRuirui';
const REPO_NAME = 'mozi-agent';

const ALL_WORKFLOWS = ['desktop-macos', 'mobile-ios'];

function computeSha256(filePath) {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

async function requestCodemagic(endpoint, method = 'GET', body = null, retries = 3) {
  const options = {
    method,
    headers: {
      'x-auth-token': CODEMAGIC_TOKEN,
      'Content-Type': 'application/json',
    },
    signal: AbortSignal.timeout(20000),
  };
  if (body) {
    options.body = JSON.stringify(body);
  }

  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const url = endpoint.startsWith('http') ? endpoint : `https://api.codemagic.io${endpoint}`;
      const res = await fetch(url, options);
      const text = await res.text();
      try {
        return { ok: res.ok, status: res.status, data: JSON.parse(text) };
      } catch {
        return { ok: res.ok, status: res.status, data: text };
      }
    } catch (e) {
      if (attempt === retries) {
        return { ok: false, status: 0, data: e instanceof Error ? e.message : String(e) };
      }
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
}

async function triggerBuild(workflowId, branch = 'master', tag = null) {
  const payload = {
    appId: CODEMAGIC_APP_ID,
    workflowId,
  };
  if (tag) {
    payload.tag = tag;
  } else {
    payload.branch = branch;
  }

  const res = await requestCodemagic('/builds', 'POST', payload);
  if (!res.ok) {
    console.error(`❌ 触发工作流 [${workflowId}] 失败 (HTTP ${res.status}):`, res.data);
    return null;
  }
  const buildId = res.data.buildId || res.data._id;
  console.log(`🚀 已触发 [${workflowId}] -> Build ID: ${buildId}`);
  return { workflowId, buildId, data: res.data };
}

async function getBuildStatus(buildId) {
  const res = await requestCodemagic(`/builds/${buildId}`, 'GET');
  if (!res.ok) return null;
  return res.data.build;
}

async function downloadArtifact(artifact, outputDir) {
  const filename = artifact.name || path.basename(artifact.url || 'artifact');
  const targetPath = path.join(outputDir, filename);

  let downloadUrl = artifact.url;
  if (artifact.secureFilename) {
    const pubRes = await requestCodemagic(
      `/artifacts/${encodeURIComponent(artifact.secureFilename)}/public-url`,
      'POST',
      {
        expiresAt: Math.floor(Date.now() / 1000) + 3600,
      },
    );
    if (pubRes.ok && pubRes.data?.url) {
      downloadUrl = pubRes.data.url;
    }
  }

  console.log(`⬇️ 正在下载产物: ${filename} ...`);
  const headers = {};
  if (downloadUrl.includes('codemagic.io')) {
    headers['x-auth-token'] = CODEMAGIC_TOKEN;
  }
  const res = await fetch(downloadUrl, { headers });
  if (!res.ok) {
    throw new Error(`下载 ${filename} 失败 (HTTP ${res.status})`);
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(targetPath, buffer);
  console.log(`✅ 下载完成: ${filename} (${(buffer.length / 1024 / 1024).toFixed(2)} MB)`);
  return targetPath;
}

function extractIfBundle(downloadedPath, outputDir) {
  if (downloadedPath.endsWith('.zip')) {
    const extractDir = path.join(outputDir, path.basename(downloadedPath, '.zip') + '_extracted');
    try {
      fs.mkdirSync(extractDir, { recursive: true });
      if (process.platform === 'win32') {
        execFileSync('powershell', ['-NoProfile', '-Command', `Expand-Archive -Path '${downloadedPath}' -DestinationPath '${extractDir}' -Force`]);
      } else {
        execFileSync('unzip', ['-o', downloadedPath, '-d', extractDir]);
      }
      const found = [];
      function walk(dir) {
        for (const f of fs.readdirSync(dir)) {
          const full = path.join(dir, f);
          if (fs.statSync(full).isDirectory()) walk(full);
          else if (/\.(dmg|appimage|deb|apk|ipa|exe|zip)$/i.test(f) && !f.endsWith('_artifacts.zip')) {
            found.push(full);
          }
        }
      }
      walk(extractDir);
      if (found.length > 0) return found;
    } catch (e) {
      console.warn('解压产物包失败，回退直接使用原文件:', e.message);
    }
  }
  return [downloadedPath];
}

async function uploadToGiteeRelease(filePath, tag) {
  const filename = path.basename(filePath);
  const fileBytes = fs.readFileSync(filePath);
  const sha = computeSha256(filePath);

  const relRes = await fetch(
    `https://gitee.com/api/v5/repos/${REPO_OWNER}/${REPO_NAME}/releases/tags/${tag}?access_token=${GITEE_TOKEN}`,
  );
  if (!relRes.ok) {
    console.warn(`⚠️ 无法在 Gitee 找到对应 tag (${tag}) 的 Release`);
    return;
  }
  const release = await relRes.json();
  const releaseId = release.id;
  const existingAssets = new Set((release.assets || []).map((a) => a.name));

  if (!existingAssets.has(filename)) {
    console.log(`⬆️ 上传至 Gitee Release: ${filename}...`);
    const form = new FormData();
    form.append('access_token', GITEE_TOKEN);
    form.append('file', new Blob([fileBytes]), filename);
    const upRes = await fetch(
      `https://gitee.com/api/v5/repos/${REPO_OWNER}/${REPO_NAME}/releases/${releaseId}/attach_files`,
      {
        method: 'POST',
        body: form,
      },
    );
    if (!upRes.ok) {
      const errText = await upRes.text();
      throw new Error(`上传 ${filename} 失败 (HTTP ${upRes.status}): ${errText}`);
    }
    console.log(`✅ Gitee 上传成功: ${filename}`);
  } else {
    console.log(`ℹ️ Gitee 已存在 ${filename}，跳过`);
  }

  // 上传 .sha256 校验文件
  const shaFilename = `${filename}.sha256`;
  if (!existingAssets.has(shaFilename)) {
    console.log(`⬆️ 上传校验文件: ${shaFilename}...`);
    const formSha = new FormData();
    formSha.append('access_token', GITEE_TOKEN);
    formSha.append('file', new Blob([`${sha}  ${filename}\n`]), shaFilename);
    const shaRes = await fetch(
      `https://gitee.com/api/v5/repos/${REPO_OWNER}/${REPO_NAME}/releases/${releaseId}/attach_files`,
      {
        method: 'POST',
        body: formSha,
      },
    );
    if (!shaRes.ok) {
      const errText = await shaRes.text();
      throw new Error(`上传 ${shaFilename} 失败 (HTTP ${shaRes.status}): ${errText}`);
    }
    console.log(`✅ Gitee 校验文件上传成功: ${shaFilename}`);
  }
}

async function main() {
  const args = process.argv.slice(2);
  const isWatch = args.includes('--watch') || args.includes('--download');
  const isUploadGitee = args.includes('--upload-gitee');

  let branch = 'master';
  let tag = null;

  const branchIdx = args.indexOf('--branch');
  if (branchIdx !== -1 && branchIdx + 1 < args.length) branch = args[branchIdx + 1];

  const tagIdx = args.indexOf('--tag');
  if (tagIdx !== -1 && tagIdx + 1 < args.length) tag = args[tagIdx + 1];

  let selectedWorkflows = ALL_WORKFLOWS;
  const wfIdx = args.indexOf('--workflows');
  if (wfIdx !== -1 && wfIdx + 1 < args.length) {
    selectedWorkflows = args[wfIdx + 1].split(',').map((s) => s.trim());
  }

  console.log(`=======================================================`);
  console.log(`🚀 Mozi Codemagic 多平台自动化云构建发布系统`);
  console.log(`   Codemagic App: ${CODEMAGIC_APP_ID}`);
  console.log(`   目标分支/标签: ${tag ? `Tag: ${tag}` : `Branch: ${branch}`}`);
  console.log(`   选定工作流: ${selectedWorkflows.join(', ')}`);
  console.log(`=======================================================\n`);

  const activeBuilds = [];
  for (const wf of selectedWorkflows) {
    const res = await triggerBuild(wf, branch, tag);
    if (res) activeBuilds.push(res);
  }

  if (!isWatch) {
    console.log('\n💡 提示: 已成功派发所有云端构建任务！');
    console.log('   您可以在 Codemagic 控制台查看进度: https://codemagic.io/apps');
    console.log(
      '   若需实时轮询等待并自动下载/上传至 Gitee，请使用: node scripts/release-codemagic.mjs --watch --upload-gitee',
    );
    return;
  }

  console.log('\n⏳ 开始持续监听云端构建进度直至完成...\n');
  const outputDir = path.resolve('release-assets', 'cloud-builds');
  fs.mkdirSync(outputDir, { recursive: true });

  const completed = new Set();
  const successful = new Set();
  const failed = new Set();

  while (completed.size < activeBuilds.length) {
    for (const b of activeBuilds) {
      if (completed.has(b.buildId)) continue;
      const status = await getBuildStatus(b.buildId);
      if (!status) continue;

      const state = status.status;
      const timeStr = new Date().toLocaleTimeString();
      console.log(`[${timeStr}] 工作流 [${b.workflowId}] (${b.buildId}): ${state}`);

      if (state === 'finished') {
        console.log(`\n🎉 [${b.workflowId}] 云构建成功！`);
        completed.add(b.buildId);
        successful.add(b.buildId);

        const artifacts = status.artefacts || status.artifacts || [];
        console.log(`   产物数量: ${artifacts.length}`);
        for (const art of artifacts) {
          try {
            const downloadedPath = await downloadArtifact(art, outputDir);
            const filesToUpload = extractIfBundle(downloadedPath, outputDir);
            for (const f of filesToUpload) {
              if (isUploadGitee && tag) {
                await uploadToGiteeRelease(f, tag);
              }
            }
          } catch (e) {
            console.error(`   处理产物失败:`, e.message);
          }
        }
      } else if (state === 'failed' || state === 'canceled') {
        console.error(`\n❌ [${b.workflowId}] 构建终止: ${state} - ${status.message || ''}`);
        completed.add(b.buildId);
        failed.add(b.buildId);

        // 输出失败详细日志
        for (const action of status.buildActions || []) {
          if (action.status === 'failed') {
            console.error(`   🚨 失败步骤: ${action.name}`);
            for (const sub of action.subactions || []) {
              if (sub.status === 'failed' && sub.logUrl) {
                const logRes = await requestCodemagic(
                  sub.logUrl.replace('https://api.codemagic.io', ''),
                  'GET',
                );
                if (logRes.ok) {
                  const lines = String(logRes.data).split('\n');
                  console.error('   --- 日志末尾 20 行 ---');
                  console.error(lines.slice(-20).join('\n'));
                  console.error('   ----------------------');
                }
              }
            }
          }
        }
      }
    }

    if (completed.size < activeBuilds.length) {
      await new Promise((r) => setTimeout(r, 15000));
    }
  }

  console.log('\n=======================================================');
  console.log(`🏁 所有工作流构建监控结束！`);
  console.log(`   成功: ${successful.size} / ${activeBuilds.length}`);
  console.log(`   失败: ${failed.size} / ${activeBuilds.length}`);
  console.log(`=======================================================`);

  if (failed.size > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('执行异常:', err);
  process.exit(1);
});
