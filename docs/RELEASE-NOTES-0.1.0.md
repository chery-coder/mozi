# Mozi v0.1.0 — 企业级智能体架构、多模态工具链与桌面端发布

Mozi（墨子）是一个以高安全、高自律与强执行力为核心理念的开源 Coding Agent。机关术造工具，名辩术讲逻辑，守城术筑安全。

v0.1.0 是 Mozi 的首个里程碑版本，完成了从核心循环、三层策略引擎、MCP 客户端、多模型 Provider 适配到跨平台桌面端与 CLI 的全链路闭环。

---

## 🌟 核心特性与功能亮点

### 1. 现代化多端桌面应用 (Mozi Studio)
- **跨平台桌面端**：基于 Electron 33 + React 18 + Vite 构建，开箱即用的现代化暗色设计界面。
- **双工作模式切换**：支持快捷键快速切换 Chat 模式（即时问答、解释、搜索）与 Work 模式（全自主工程编码）。
- **协同产物查看器 (ArtifactViewer)**：实时预览 HTML、Markdown、数据表与代码产物，支持局部划线批注、双向反馈闭环。
- **免打扰侧边抽屉 (SideChatDrawer)**：长任务执行过程中可无缝唤起轻量侧边讨论，验证思路而不破坏主任务上下文。
- **画板标注与 Appshot 截图**：支持矩形/箭头/文字标绘，与前台应用窗口 Accessibility 树智能捕获提取。
- **实时 Token 与成本监控**：毫秒级统计输入、输出与计费进度条，80% 琥珀色预警，超额红线保护。

### 2. 强大的多提供商与自动 Fallback 容灾链
- **主流模型全覆盖**：深度支持 OpenAI 兼容网关（DeepSeek / Qwen / GLM / Ollama 等）、Anthropic Claude 原生 Messages API、Google Gemini 原生 API 以及商汤日日新等国内大模型。
- **双通道深度思考**：原生解耦捕获模型的 Reasoning（思考链）与 Content（正式回复），过程更透明。
- **多端点故障无缝降级**：内置 ProviderRegistry 级联降级链，当主端点遭遇网络故障、欠费或 429 限流时，毫秒级无缝自动切换至备用模型。

### 3. 企业级安全策略与沙箱防护 (Policy Engine)
- **三档权限模式**：`readonly`（请求批准）/ `auto`（帮我批准）/ `full-auto`（完全访问权限）。
- **四级风险审计**：工具调用划分为 read / write / exec / meta，外网访问、敏感凭据读取、高危命令（如 rm -rf）强制二次拦截批准。
- **L0–L2 隔离沙箱**：集成进程超时强杀与非零状态码安全透传。

### 4. 扩展工具体系与 MCP 协议原生支持
- **内置全套工具箱**：覆盖文件读写、结构化精准 Patch 应用、Git 结构化调用、沙箱执行、浏览器无头控制、多模态视觉核验。
- **原生 MCP Client**：全面支持 Streamable HTTP 传输协议、SSE 有状态粘包分片恢复、OAuth 2.0 鉴权与第三方 MCP Server 自动桥接。

---

## 📦 二进制产物下载与校验 (Assets)

| 文件名 | 适用平台 / 类型 | 说明 | 校验文件 |
| :--- | :--- | :--- | :--- |
| `Mozi-Setup-0.1.0-x64.exe` | Windows (x64) | Mozi Studio 桌面端安装程序 (NSIS) | `Mozi-Setup-0.1.0-x64.exe.sha256` |
| `Mozi-0.1.0-arm64.dmg` | macOS (Apple Silicon M系列) | Mozi Studio macOS 磁盘镜像安装包 | `Mozi-0.1.0-arm64.dmg.sha256` |
| `Mozi-0.1.0-x64.dmg` | macOS (Intel x86_64) | Mozi Studio macOS 磁盘镜像安装包 | `Mozi-0.1.0-x64.dmg.sha256` |
| `Mozi-0.1.0-x64.AppImage` | Linux (x86_64 通用) | Mozi Studio Linux 免安装便携应用 | `Mozi-0.1.0-x64.AppImage.sha256` |
| `Mozi-0.1.0-amd64.deb` | Linux (Debian / Ubuntu) | Mozi Studio Linux deb 安装包 | `Mozi-0.1.0-amd64.deb.sha256` |
| `Mozi-v0.1.0-release.apk` | Android (Android 8.0+) | Mozi Mobile 移动端安装包 (APK) | `Mozi-v0.1.0-release.apk.sha256` |
| `Mozi-v0.1.0-ios.ipa` | iOS (iOS 15.0+) | Mozi Mobile 移动端安装包 (IPA) | `Mozi-v0.1.0-ios.ipa.sha256` |
| `mozi-cli-v0.1.0-all.zip` | 跨平台 (Node.js 20+) | Mozi CLI 命令行独立绿色分发包 | `mozi-cli-v0.1.0-all.zip.sha256` |
| `SHA256SUMS.txt` | 汇总清单 | 全部发行产物的校验码合集 | - |

---

## 🔒 完整性校验说明

在终端中执行以下命令校验下载文件的完整性：

```powershell
# Windows PowerShell 校验
Get-FileHash Mozi-Setup-0.1.0-x64.exe -Algorithm SHA256
Get-Content checksums/Mozi-Setup-0.1.0-x64.exe.sha256

# Linux / macOS 校验
sha256sum -c checksums/Mozi-Setup-0.1.0-x64.exe.sha256
```
