# Mozi v0.2.0 — 全阶段智能体能力拓展、双端全量镜像对齐与极简视觉重构

Mozi（墨子）是一个以高安全、高自律与强执行力为核心理念的开源 Coding Agent。机关术造工具，名辩术讲逻辑，守城术筑安全。

v0.2.0 在首个闭环版本之上完成了五阶段能力拓展、后台守护进程与 VS Code 扩展生态搭建、桌面端与移动端全量镜像对齐，以及全端 Apple 极简设计语言重构。

---

## 🌟 核心特性与版本亮点

### 1. 智能体核心能力与自主闭环升级
- **Skills 与规则引擎 (`@mozi/skills`)**：支持技能目录扫描、规则匹配与动态注入，可在 CLI、桌面端及远程移动端统一启用、停用与热重载。
- **代码智能与多文件工作流 (`@mozi/code-intel` & `@mozi/workflow`)**：集成 AST 符号大纲、跨文件引用追踪与 LSP 客户端连接；支持 YAML 声明式工作流编排与基于真实 Git Worktree 的多候选方案竞速收敛。
- **TDD 自愈闭环 (`@mozi/test-runner`)**：自动解析测试失败栈与源码诊断信息，驱动修改—重跑—收敛自愈循环。
- **智能模型路由与成本账本 (`SmartModelRouter` & `CostLedger`)**：按任务复杂度与配额策略动态路由模型，并提供 `mozi eval` 与 L2 / L3 基准任务验证。

### 2. 守护进程、CLI 增强与 IDE 扩展
- **后台守护与增强命令**：新增 `mozi daemon` 守护进程模式，以及 `skill`、`workflow`、`mcp`、`autopilot` CLI 子命令与 Rich TUI 渲染。
- **PR Autopilot 与基准闭环**：支持从任务到 GitHub/Git PR 自动化生成与评审流转。
- **VS Code Companion (`@mozi/vscode-extension`)**：接入 `mozi daemon`，提供侧栏对话、行内 CodeLens、选区上下文同步及编译诊断一键修复。

### 3. 桌面端伴侣交互与极简视觉重构
- **伴侣效率工作台**：新增 `QuickPromptBar`、持久化 `CanvasLayout` 分栏工作区、`VoiceOrb` 语音听写与播报交互以及全局快捷键唤醒。
- **极简设计规范落地**：统一迁移至语义化 CSS 变量主题、Geist 字体栈与 Reicon 图标规范，重塑桌面端与移动端视觉层级、间距栅格与桌面端安全三角级联菜单。

### 4. 桌面端与移动端全量镜像对齐 (Full Mirror Parity)
- **全通道远程网关与 RBAC**：`RemoteGatewayServer` 与 `@mozi/protocol` 完整打通 Workspace 文件浏览/编辑、Git Diff 逐行审阅、定时任务、MCP 管理、Skills 管理、Canvas 产物协同与 Sub-Agent 状态镜像，并按权限矩阵严格校验设备能力。
- **移动端全新工作流页面 (`@mozi/mobile`)**：新增 `WorkspacePage` 与 `DiffReviewPage`，与 `SessionsPage`、`ApprovalsPage`、`TasksPage`、`DevicePage` 构成完整的移动远程控制闭环，完成真实 WSS 端到端回归测试。

---

## 📦 二进制产物下载与校验 (Assets)

| 文件名 | 适用平台 / 类型 | 说明 | 校验文件 |
| :--- | :--- | :--- | :--- |
| `Mozi-Setup-0.2.0-x64.exe` | Windows (x64) | Mozi Studio 桌面端安装程序 (NSIS) | `Mozi-Setup-0.2.0-x64.exe.sha256` |
| `Mozi-0.2.0-arm64.dmg` | macOS (Apple Silicon M系列) | Mozi Studio macOS 磁盘镜像安装包 | `Mozi-0.2.0-arm64.dmg.sha256` |
| `Mozi-0.2.0-x64.dmg` | macOS (Intel x86_64) | Mozi Studio macOS 磁盘镜像安装包 | `Mozi-0.2.0-x64.dmg.sha256` |
| `Mozi-0.2.0-x86_64.AppImage` | Linux (x86_64 通用) | Mozi Studio Linux 免安装便携应用 | `Mozi-0.2.0-x86_64.AppImage.sha256` |
| `Mozi-0.2.0-amd64.deb` | Linux (Debian / Ubuntu) | Mozi Studio Linux deb 安装包 | `Mozi-0.2.0-amd64.deb.sha256` |
| `Mozi-v0.2.0-release.apk` | Android (Android 8.0+) | Mozi Mobile 移动端安装包 (APK) | `Mozi-v0.2.0-release.apk.sha256` |
| `Mozi-v0.2.0-ios.ipa` | iOS (iOS 15.0+) | Mozi Mobile 移动端安装包 (IPA) | `Mozi-v0.2.0-ios.ipa.sha256` |
| `mozi-cli-v0.2.0-all.zip` | 跨平台 (Node.js 20+) | Mozi CLI 命令行独立绿色分发包 | `mozi-cli-v0.2.0-all.zip.sha256` |
| `SHA256SUMS.txt` | 汇总清单 | 全部发行产物的 SHA-256 校验码合集 | - |

---

## 🔒 完整性校验说明

在终端中执行以下命令校验下载文件的完整性：

```powershell
# Windows PowerShell 校验
Get-FileHash Mozi-Setup-0.2.0-x64.exe -Algorithm SHA256
Get-Content Mozi-Setup-0.2.0-x64.exe.sha256

# macOS / Linux 校验
sha256sum -c Mozi-0.2.0-arm64.dmg.sha256
sha256sum -c Mozi-v0.2.0-ios.ipa.sha256
```
