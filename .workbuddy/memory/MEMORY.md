# Mozi（墨子）项目长期记忆

## 仓库与构建（务必遵守）
- pnpm + turbo + TypeScript（NodeNext + project references + composite）monorepo，位于 `D:/codex/mozi`。
- **绝不要跑 `tsc -b tsconfig.base.json`**：base 仅供 extends、无 outDir，会污染源码目录（曾把 .js/.d.ts 吐到 288 个源文件旁）。
  正确做法：**逐包** `tsc -b packages/<pkg>/tsconfig.json`（重定向输出到文件再读）。
- 本机未跑 `pnpm install`：`node_modules/@mozi/*` 靠手工 junction symlink 解析；类型解析靠各 package tsconfig 的 `baseUrl` + `paths` 指向 `../<pkg>/dist/index.d.ts`。
- tsconfig.base 开启 `strict` / `noUncheckedIndexedAccess` / `noImplicitOverride` / `verbatimModuleSyntax`：`args[0]`、`tools[0]` 需 `!` 或 `?.`。
- 构建用绝对路径 node：`C:/Users/A/.workbuddy/binaries/node/versions/22.22.2-3/node.exe` + `node_modules/.pnpm/typescript@5.9.3/.../tsc.js`。
- 环境：bash 的 coreutils（dirname/head/cat/rm）时好时坏；**PowerShell 最可靠**，写 UTF-8 用 `[System.IO.File]::WriteAllText`。Windows 下 node ESM 脚本导入本地文件需 `file:///` URL。
- 无 pnpm 环境跑运行时验证：用独立 node ESM 脚本（`_tmp_*.mjs`）+ 回环 transport，替代 vitest 交互测试；跑完清理临时文件。

## 类型归属（容易搞错）
- `JSONSchema` → `@mozi/tools`
- `ChatMessage` / `ToolResult` / `RunInput` / events → `@mozi/shared`
- `ChatRequest` → `@mozi/providers`

## 关键架构决策
- **子智能体审批冒泡走"宿主实时通道"**：父 `run()` 生成器会阻塞在 `executeOne → tool.execute → supervisor`，子智能体事件无法经父 yield 流送出。因此 `AgentEngine` 提供 `setHostEventSink(onEvent)` / `emitLive(event, originSessionId?)`，子事件绕开生成器直打宿主 sink；factory 暴露 `onEvent` 选项。**supervisor 只 emit、不 appendEvent**（事件唯一来源是 engine.log，否则重复）。
- 子智能体 = 又一次 `AgentEngine.run()`（Supervisor 模式），策略 `child = min(parent, template)`，工具取交集；子会话落 `subs/<id>/events.jsonl`。
- 审批网关 `InteractiveApprovalGateway` 需 `early` map：sink 可能在 `approval.request` 注册前同步触发（竞态）。
- Auto-Compact 的 `turnsSinceLastCompact` 初值用 `-1` 哨兵（"从未压缩"），`shouldCompact` 需 `>= 0` 才拦 min-interval，否则首轮永远压不了。

## 打包 / 运行期资源（踩过坑）
- **非代码资源不会被自动复制**：`packages/core/src/prompts/**.md` 是 `PromptAssets` 的运行期真源，tsc / esbuild 都只处理代码。必须在三处显式复制：core 的 `build` 脚本调 `scripts/copy-prompts.mjs` → `core/dist/prompts`；`desktop/scripts/bundle.mjs` 的 `copyPromptAssets()` → `desktop/dist/prompts`；`package.mjs` 的 `copies` 与 asar `files` 白名单加 `dist/prompts/**/*`。漏任一处，打包后一发消息就报 `ERR_TOOL_INTERNAL: prompts 目录未找到（identity.md 缺失）`。
- **esbuild `format:'cjs'` 下 `import.meta` 为空对象**（有明确 WARNING）。任何"自定位模块目录"的加载器必须**优先 `__dirname`**，再退化 `import.meta.url`，且**每个候选独立 try/catch** —— 用一个外层 try 包住全部会把 TypeError 吞掉、候选列表变空。
- **esbuild 默认 `charset:'ascii'`**：产物里中文变成 `\uXXXX` 转义，用原文正则 grep 产物会误判"不存在"。
- `desktop/scripts/package.mjs` 的 `cleanReleaseDir()` 与宿主 safe-delete 守卫冲突（rmSync 与 renameSync 双失败即抛错）。**逃生门：`MOZI_RELEASE_DIR` 指向不存在的全新目录**，该函数直接 return。
- `packages/desktop/release/**/app.asar` 被外部句柄占用时**可原地覆盖、不可删除**（EBUSY/EPERM）；落产物用 `copyFileSync` 覆盖而非 move/delete。

## 真机验证 / 隔离提交（重要，新增）
- **本机 `ELECTRON_RUN_AS_NODE=1`**：会让 `electron.exe` 退化成纯 Node（`require('electron')` 拿不到 API、`--no-sandbox` 报 node 风格 `bad option`、脚本静默无输出）。用真实 Electron 跑验证**必须 `delete env.ELECTRON_RUN_AS_NODE`**。此前「本沙箱无法启动 electron.exe」的结论是误判，真因即此变量。
- **端到端驱动渲染进程不需要 puppeteer**：node 22 自带全局 `fetch` + `WebSocket` —— 产物加 `--remote-debugging-port=<p>`，`fetch 127.0.0.1:<p>/json/list` 取 `webSocketDebuggerUrl`，发 `Runtime.evaluate`（`awaitPromise:true, returnByValue:true`）即可读 DOM / 调 `window.mozi.invoke`。
- 模拟点击用 `dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,view:window}))`；**`element.click()` 不保证触发 React onClick**。2560×1440 截图的 base64(≈688KB) 经 IPC 回传需 **≥5s** 才稳定，等 4s 会误判「没反应」。
- **asar 内容校验必须 `asar.extractAll()` 后读文件**；`extractFile()` 会失败，且易被 try/catch 吞成「全项 false」的假阴性。
- vite 生产构建**压缩局部变量名** → 校验产物要 grep **字符串字面量 / class 名 / CSS 规则名**，不要 grep 变量名。esbuild（main bundle）默认 `charset:'ascii'`，中文变 `\uXXXX`。
- renderer 的 `tsc -p tsconfig.renderer.json` 在本环境**本来就报一片错**（react 类型解析不全：`JSX.IntrinsicElements`/`useCallback`/`clientX`）→ 判断「是否引入新错误」必须 **A/B 对照**——首选 `git diff HEAD -- <file>` 文本比对（diff 里没有的行 = HEAD 上也这样 = 既有错误），零副作用；**并发会话共仓时禁用 `git stash`**（SIGTERM 风险 + stash 动工作区与并发写冲突）。
- **隔离提交的基线**：并发会话会在我操作期间高频重写同一批文件，**「改动前快照」与 HEAD 都可能不一致**（本轮发生过：pre↔post diff 混入对方的 provider 重构）⇒ 唯一权威基线是 `git show HEAD:<path>`，在其上手工重放自己的 hunk（Edit 精确匹配成功本身即「锚点存在」的证明），再用 `hash-object -w --path <rel>` + `update-index --cacheinfo` 只写 index。`ts.transpileModule`（parse-only，零副作用）可先校验语法。
- **取 HEAD 基线要用 blob 而非 shell 重定向**：node `execFileSync('git',['cat-file','blob','HEAD:<path>'])` 拿 Buffer → `toString('utf8')` → 在 JS 里锚点断言+替换 → 写快照。PowerShell `git show | Out-File` 会改行尾、受控制台编码影响；blob 路线字节精确，还能自动探测 `\r\n`/`\n` 供插入文本复用。**最快的自检**：挑一个无并发改动的文件（如 `styles.css`），断言「重建快照 === 工作区文件」逐字节相等；再用 `git diff --cached HEAD --numstat` 做权威口径。
- **快照校验定稿（2026-09-15 实战）**：锚点唯一命中 + 每个 hunk 块在工作区「连续行精确存在」（忽略行尾：HEAD 可能 LF、工作区 CRLF，整块 includes 因行尾永不命中，按行须 `/\r?\n/` split）+ forbidden 词（并发功能标志）不出现 + `ts.transpileModule` 语法校验。**禁用单指针顺序覆盖率检查**——第一个真 miss（并发改写行）会把游标滑穿全文，产生大面积假 miss。
- **会话级临时规则（「本会话一律允许」）已在 SettingsStore 内存态管理**（`appendSessionAllow` 等，6a42a33）：按「会话+工具」去重、不落盘、重启过期；持久 policyRules 在 load 时迁移清洗存量 `once-*` 与完全重复项。勿再往持久层写会话规则。
- **Windows 命令输出陷阱**：PowerShell `>` 重定向原生 exe 输出是 UTF-16（Read 前须 `Get-Content -Encoding Unicode` 转码）；node 子进程 stdout 经常被吞——**一律写文件中转**；`Remove-Item` 循环删除可能静默全失败，删文件用 `node fs.unlinkSync`。
- **端到端 harness：会话选中是竞态的**。点 `.session-item` 后输入栏可能出现、随后被 `refresh()` 重新挂载（`activeSessionId` 复位）→ 某一步查询元素得到 `null`，看起来像「点了按钮整个输入栏消失」。**每个交互步骤前都要轮询 ENSURE**（元素不在就重新点会话项，最多 30×300ms），不要只等固定 ms。诊断脚本需 `Runtime.enable` + `Log.enable` 并收集 `Runtime.exceptionThrown` / `consoleAPICalled`，再 dump `document.body.innerText`（ErrorBoundary 渲染整块 `<pre>`）。

## .git 灾难恢复（2026-09-15 实战）
- 本仓 .git 曾发生「refs 目录消失 + pack idx 上千对象加载失败 + loose blob 缺失」的全面损坏（诱因不明：SIGTERM 打断的 stash / 并发会话操作均有嫌疑）。
- 恢复套路（远程是权威备份）：① `rename('.git','.git-broken-<date>')` 保留残骸；② `git clone --no-checkout <remote>` 临时目录，把新 `.git` rename 进项目；③ **`git reset --mixed HEAD`** 把 index 对齐 HEAD（--no-checkout 的 index 为空，status 全显示 D；mixed reset 只动 index 不碰工作区）；④ 按自己的改动清单**白名单精确 `git add <files>`**（工作区可能有并发会话的未提交文件，不能混入）；⑤ commit + push + `ls-remote` 验证。
- git 调用统一走 `execFileSync('C:/Users/A/.workbuddy/binaries/PortableGit/versions/1.2.0/cmd/git.exe', [...], {cwd})`——bash 的 git shim（dirname 缺失 → `cd: null directory`）会让 PATH 解析的 git 偶发报 "not a git repository"，即使 cwd 正确。

## 桌面端 renderer 约定
- 组件用 `useApp()` 取 `t`（`renderer/i18n.ts`，`useApp` 无 Provider 会抛错）；文案一律进 `i18n.ts` 的 zh/en 两套字典，键名用点分命名空间（`chat.*` / `settings.*` / `perm.*`）。
- 下拉/弹层参考已有 `.theme-dropdown` 家族（`position:relative` + `absolute` 菜单 + `.active` 高亮）。**输入栏里的弹层必须向上弹**（`bottom:100%`）：输入栏在窗口底部，向下弹会被裁。`.input-bar` 与 `.content` 是 `main` 下的兄弟节点，`main` 无 `overflow:hidden`，故向上弹不会被裁。
- 控件高度统一走 `--control-h:38px`；`.input-row` 是 `align-items:center` 的 flex 行，行内小徽标需显式高度（`.input-row > .perm-menu > .perm-badge { height:22px }`）。
- **权限模式（PolicyMode）三档 ↔ UI 文案**：`readonly`=请求批准 / `auto`=帮我批准 / `full-auto`=完全访问权限。徽标配色沿用 `.perm-badge` 变体 `readonly`(灰) / `limited`(琥珀) / `full`(红)。决策表见 `@mozi/policy` 的 `DEFAULT_TABLE`（readonly: write/exec deny；auto: exec ask；full-auto: 全 allow），另有 `BUILTIN_RULES`（`R_net` 外网命令 ask、`R_secrets` 写 .env ask、`R_rm_rf` deny）。入口两处共用同一 `config:set { policyMode }` 存储：输入栏徽标（`PermissionMenu.tsx`）与设置页下拉。

## 交付节奏 / 用户偏好
- 全程不暂停推进：按 `docs/开发任务.md` 端到端执行整批任务，不在 capability 之间设人工 checkpoint。
- 每次代码改完直接 commit + push；跨会话要能清晰复述上一轮的问题与决策。
- 里程碑完成后同步更新 `docs/开发任务.md` 的章节与里程碑状态行。

## MCP 客户端传输层（mcp-client 包，踩坑汇总）
- **排查方法论**：客户端 vs 服务端问题先用「裸 fetch 探测真实端点」定分界（initialize 裸发能否秒回），再链路插桩，最后本地 http server mock 复刻真实行为做回归。不要一轮修完再验，逐层切。
- **Figma Dev Mode MCP（127.0.0.1:3845）真实行为**：`/mcp`（Streamable HTTP）initialize 响应走 POST 流且秒回，后续响应可能路由到 GET 会话流；GET 推送流只收 `Accept: text/event-stream`（带 Content-Type 直接 409）。`/sse` 是 legacy HTTP+SSE：GET 长连流 + `endpoint` 事件下发 POST 地址 + 202 响应。**tools/list 无响应 = Figma 服务端 FigmaAgent 会话失联（社区已知）**，需在 Figma 偏好设置关/开「Enable Dev Mode MCP Server」或重启 Figma，客户端无法绕过。
- **客户端实现铁律**：① SSE 解析必须跨 chunk 状态机（半行、未终结事件、流结束 flush），8 字节分片都会踩；② JSONRPC request() 绝不能 await send（流式服务器不关流 → 30s 假超时），send 失败要 reject 对应 pending；③ legacy 传输的泵循环必须后台化（`void pump()`），否则 `await start()` 死锁；④ 连接失败原因要透出到 UI（McpBridge.connectError map），吞错 = 用户只看到 offline。
