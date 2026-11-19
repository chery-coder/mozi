# 墨子 (Mozi) · 能力进阶与演进路线规划开发文档

> **版本**：v2.1 规划标准案  
> **前置依赖**：M0~M5 核心功能闭环已完成（引擎/工具/四级沙箱/MCP/桌面/移动端/记忆/Hooks/Git与浏览器/Token预警）  
> **定位**：指导墨子从「命令型交互智能体」向「深层工程自治 + 极致桌面伴随」新一代编码智能体演进的技术设计与执行清单。

---

## 目录

- [一、演进背景与愿景](#一演进背景与愿景)
- [二、六大核心能力进阶方向](#二六大核心能力进阶方向)
  - [方向 1：代码语义图谱与 LSP/AST 深度集成](#方向-1代码语义图谱与-lspast-深度集成)
  - [方向 2：自动化测试驱动与自愈修复闭环](#方向-2自动化测试驱动与自愈修复闭环)
  - [方向 3：DAG 工作流编排与投机并行竞速](#方向-3dag-工作流编排与投机并行竞速)
  - [方向 4：技能系统（Skills）与插件生态标准](#方向-4技能系统skills与插件生态标准)
  - [方向 5：IDE 伴侣扩展与常驻守护进程（Daemon）](#方向-5ide-伴侣扩展与常驻守护进程daemon)
  - [方向 6：对齐最新 ChatGPT 桌面端旗舰交互体验（Desktop Companion）](#方向-6对齐最新-chatgpt-桌面端旗舰交互体验desktop-companion)
- [三、架构演进与跨模块契约](#三架构演进与跨模块契约)
- [四、里程碑规划与任务执行清单 (M6 ~ M8)](#四里程碑规划与任务执行清单-m6--m8)
- [五、技术决策与风险防护](#五技术决策与风险防护)

---

## 一、演进背景与愿景

墨子在 M0~M5 阶段已完成了坚实的工程基座建设：
- **引擎层**：稳健的 Agent Loop、Token 动态压缩（Auto-Compact）、新鲜度追踪、分层会话持久化与 Fork/GC。
- **工具与安全**：事务型 PatchEngine、四级沙箱（L0~L3）、细粒度风险分析与审批流。
- **协议与端侧**：统一的 `@mozi/protocol`、全功能 MCP 客户端、桌面端 Monaco 逐 hunk 审阅、移动端端到端加密控制。

然而，在严肃日常工程研发场景中，智能体仍需攻克两大维度的体验鸿沟：
1. **工程自治深度**：代码不仅要“能写”，更要“知全貌（LSP 语义）”、“自闭环（测试自愈）”、“可推演（工作流与投机竞速）”。
2. **交互伴随密度（对齐最新 ChatGPT 桌面端）**：开发者不再希望在“全屏大窗口”与“代码编辑器”之间痛苦切换。最新版 ChatGPT 桌面端所展现的 **全局浮窗秒级唤起（Alt/Option + Space）**、**深度协同开发应用（Work with VS Code / Xcode / Terminal 自动捕获选区与报错）**、**双栏交互式画板（Canvas 局部精准重构与版本流）** 以及 **全双工低延迟实时语音伴随**，代表了下一代桌面 AI 的标准形态。

本规划将深层代码智能与现代桌面伴随体验深度融合，把墨子打造为**工程自主性强**、**全天候无缝伴随**的顶尖工程师智能体。

---

## 二、六大核心能力进阶方向

```
+---------------------------------------------------------------------------------------+
|                                    墨子 Mozi v2.1                                     |
+---------------------------------------------------------------------------------------+
| [方向 6] 对齐 ChatGPT 桌面端：全局浮窗 (Alt+Space) | Work with Apps | Canvas 双栏画板 | 实时语音  |
+---------------------------------------------------------------------------------------+
| [方向 5] IDE 伴侣生态 (VS Code Extension / JetBrains / Daemon JSON-RPC)               |
+---------------------------------------------------------------------------------------+
| [方向 4] 技能与扩展生态 (Mozi Skills / Dynamic Toolset / Rules 联邦)                   |
+---------------------------------------------------------------------------------------+
| [方向 3] 高级编排引擎 (DAG Pipeline / Speculative Multi-Draft / Smart Router)         |
+---------------------------------------------------------------------------------------+
| [方向 2] 自动化测试与自愈闭环 (Test Adapters / Failure Extraction / Self-Heal)        |
+---------------------------------------------------------------------------------------+
| [方向 1] 代码语义层 (LSP Client / Tree-sitter Outline / Symbol Graph)                |
+---------------------------------------------------------------------------------------+
| 基础引擎基石：Agent Loop | 四级沙箱 | 事务 Patch | MCP 客户端 | @mozi/protocol           |
+---------------------------------------------------------------------------------------+
```

---

### 方向 1：代码语义图谱与 LSP/AST 深度集成

#### 1. 目标
将墨子对代码库的认知能力由“纯文本行匹配”跃升为“语法与符号级理解”。在极低 Token 消耗下定位符号定义、引用网络与类型签名。

#### 2. 核心架构设计
新增独立包 `@mozi/code-intel`，向下对接通用 LSP 进程与 Tree-sitter 原生解析，向上为 `@mozi/tools` 注入 4 个精准分析工具：
1. `lsp_definition`：跨文件跳转到符号定义与实现处。
2. `lsp_references`：查找指定符号的所有引用位置（自动过滤测试/文档）。
3. `lsp_hover_type`：获取变量、函数签名及 JSDoc/Docstring，避免阅读整段实现代码。
4. `code_outline`：基于 Tree-sitter 提取文件的结构骨架（类名、公共方法签名、接口字段），压缩比可达 85% 以上。

#### 3. 关键契约与接口

```typescript
// packages/shared/src/code-intel-types.ts

export interface SymbolLocation {
  filePath: string;
  range: {
    start: { line: number; character: number };
    end: { line: number; character: number };
  };
  previewSnippet?: string;
}

export interface SymbolOutlineItem {
  name: string;
  kind: 'function' | 'class' | 'interface' | 'variable' | 'type';
  signature: string;
  exported: boolean;
  children?: SymbolOutlineItem[];
  range: { startLine: number; endLine: number };
}

export interface ILspService {
  startServer(language: string, rootDir: string): Promise<boolean>;
  getDefinition(file: string, line: number, character: number): Promise<SymbolLocation[]>;
  getReferences(file: string, line: number, character: number): Promise<SymbolLocation[]>;
  getHover(file: string, line: number, character: number): Promise<string | null>;
  getOutline(file: string): Promise<SymbolOutlineItem[]>;
  dispose(): Promise<void>;
}
```

---

### 方向 2：自动化测试驱动与自愈修复闭环

#### 1. 目标
赋能墨子具备标准的 TDD（测试驱动开发）与缺陷自愈能力。执行测试时，不再倾泻上千行控制台乱码，而是提取结构化失败断言，触发针对性的修复子循环。

#### 2. 核心架构设计
1. **测试适配器矩阵（Test Runner Adapters）**：
   - 适配 Vitest, Jest, Pytest, Go Test, Cargo Test。
   - 解析测试控制台输出，提取：总耗时、通过数、失败用例名称、调用堆栈（Stack Trace）、期望值 vs 实际值（Diff）。
2. **受影响测试筛选器（Test Impact Analyzer）**：
   - 根据本次修改的 `git diff` 识别被更动的文件及对应关联的单测文件（如 `foo.ts` -> `foo.test.ts`），进行最小范围测试，执行时间缩减 70%~90%。
3. **自愈修复模式（Self-Healing Sub-agent）**：
   - 遇到测试失败时，自动构造修复上下文，启动轻量自愈轮次（最大尝试次数可配，默认 3 次），直至测试通过或确认设计变更。

#### 3. 关键契约与接口

```typescript
// packages/shared/src/test-types.ts

export interface TestFailureAssertion {
  testSuite: string;
  testCase: string;
  errorMessage: string;
  stackTrace: string;
  expected?: string;
  actual?: string;
  sourceLocation?: { file: string; line: number };
}

export interface TestRunResult {
  runner: 'vitest' | 'jest' | 'pytest' | 'go' | 'cargo' | 'generic';
  passed: boolean;
  total: number;
  passedCount: number;
  failedCount: number;
  durationMs: number;
  failures: TestFailureAssertion[];
  rawSummary: string;
}
```

---

### 方向 3：DAG 工作流编排与投机并行竞速

#### 1. 目标
超越单一的串行任务委派，提供高级的声明式工作流编排机制，以及面向高复杂度难题的多候选方案竞速机制。

#### 2. 核心架构设计
1. **DAG 工作流引擎（Workflow Pipeline）**：
   - 开发者可使用 YAML 或 TypeScript 声明由多个阶段（Stages）组成的任务链（例如：`Architect -> Implement -> Generate-Tests -> Verify -> Code-Review`）。
   - 每个阶段均支持前置条件、分支路由、人工审批门禁点和失败重试。
2. **投机并行竞速（Speculative Multi-Draft Racing）**：
   - 针对困难 Bug 修复或复杂架构设计，墨子派发 2~3 个独立的隔离子智能体（各在一个隔离的 `git worktree` 运行不同的提示策略/假设）。
   - 完成后由内置 Reviewer 结合单测结果进行“竞技裁决”，择优自动 cherry-pick 进主工作区分支，放弃败者分支。
3. **分层模型路由（Smart Model Router）**：
   - 搜索、代码大纲提取、简单文件变更等低认知任务自动路由给轻量快速模型（如 Ollama 本地模型 / DeepSeek-V3 / Flash）。
   - 复杂架构设计与终审路由给高推理模型（如 Claude 3.5 Sonnet / o1 / GPT-4o），降低总体 API 成本 60% 以上。

---

### 方向 4：技能系统（Skills）与插件生态标准

#### 1. 目标
支持以纯声明式的 Markdown + 脚本方式低成本扩展墨子的领域专长和工作流，实现即插即用的社区生态。

#### 2. 核心架构设计
1. **技能规范目录**：
   - 工作区级：`.mozi/skills/<skill-id>/SKILL.md`
   - 全局用户级：`~/.mozi/skills/<skill-id>/SKILL.md`
2. **技能内容结构**：
   - YAML Frontmatter：包含 `name`, `description`, `triggers`（触发关键词/意图规则）、`parameters`、`requires_tools`。
   - 提示词指引（Prompt Instructions）：专业领域的上下文知识与 SOP 规范。
   - 配套脚本与模板（可选）：直接供 Agent 调用的脚本（`scripts/`）或脚手架模板。
3. **项目规则联邦（Rules Federation）**：
   - 支持 `.mozi/rules/*.md`。支持路径过滤器（如 `match: ["src/api/**"]`），当 Agent 涉及特定目录时自动精准注入上下文，避免系统提示词污染。

---

### 方向 5：IDE 伴侣扩展与常驻守护进程（Daemon）

#### 1. 目标
将墨子能力无缝注入开发者最日常的编写环境（优先 VS Code），提供侧边栏对话、内联补全/重构、选区诊断与同步光标。

#### 2. 核心架构设计
1. **Mozi 常驻守护服务（Headless Daemon）**：
   - `mozi daemon start --port 40880`：常驻后台运行，基于已有的 `@mozi/protocol` 暴露统一的 JSON-RPC / WebSocket 端点，与本地所有客户端（CLI, Desktop, IDE Extension）复用同一套会话池和沙箱。
2. **VS Code 官方伴侣扩展（`apps/vscode-extension`）**：
   - **交互侧边栏（Webview View）**：复用桌面端的轻量 React 消息流与实时 Token 状态卡片。
   - **内联快捷动作（Inline CodeLens & Context Menu）**：
     - `Mozi: 解释选区代码 (Explain)`
     - `Mozi: 重构选区 (Refactor)`
     - `Mozi: 为此函数生成单元测试 (Generate Tests)`
     - `Mozi: 修复当前编译诊断错误 (Fix Diagnostic)`
   - **双向上下文感知**：IDE 自动上报当前激活文件（Active File）、可见视图区域及选区内容至墨子的 ContextManager。

---

### 方向 6：对齐最新 ChatGPT 桌面端旗舰交互体验（Desktop Companion）

#### 1. 目标
全面对齐最新版 ChatGPT 桌面客户端（macOS & Windows）的核心体验突破，打造随处可达、免复制粘贴、沉浸协作的桌面超级伴侣。

#### 2. 五大杀手级能力对齐

```
                       最新 ChatGPT 桌面端能力矩阵 ──> 墨子对齐方案
 ┌───────────────────────────┬──────────────────────────────────────────────────────────────────┐
 │ 旗舰特性                  │ 墨子实现架构与落地方案                                            │
 ├───────────────────────────┼──────────────────────────────────────────────────────────────────┤
 │ ① 全局伴侣浮窗 (Launcher) │ Alt+Space / Option+Space 瞬时秒开悬浮输入条，免切屏，回车直达     │
 │ ② 应用感知 (Work with)    │ 自动捕获 VS Code / Xcode / Terminal 激活窗口、选区代码与报错输出    │
 │ ③ Canvas 双栏交互画板     │ 左侧对话流 + 右侧 Monaco 代码画板，支持行内定向批注、局部重构与版本对比│
 │ ④ 实时双工语音伴侣 (Voice)│ 低延迟流式音频互通 (VAD 自动切分 + 打断)，边写代码边语音研讨       │
 │ ⑤ 置顶吸附伴随模式       │ 屏幕边缘窄条悬浮 (Always on Top) + 实时呼吸灯与审批胶囊           │
 └───────────────────────────┴──────────────────────────────────────────────────────────────────┘
```

##### 2.1 全局快捷呼出与伴侣浮窗（Global Companion Launcher）
- **交互设计**：
  - 注册全局快捷键（Windows: `Alt + Space`；macOS: `Option + Space`）。
  - 弹出无边框、半透明磨砂质感的居中 mini 浮窗（类似 Spotlight / Raycast）。
  - 包含紧凑型输入框、快捷动作图标（📸 屏幕选区截图、📎 附加文件、🎙️ 语音输入、⚡ 快速选择 Agent/模型）。
  - 按 `Esc` 或失焦自动平滑淡出，不阻断、不干扰主屏幕上现有的编码环境；若有正在进行的任务，后台静默推进，在系统托盘与托盘气泡中提示。

##### 2.2 工作区与应用互联感知（Work with Apps）
- **核心痛点消除**：告别以往“复制 VS Code 选区代码 -> 切到 AI 窗口 -> 粘贴 -> 提问 -> 复制回答 -> 切回粘贴”的繁琐链路。
- **技术落地机制**：
  - **macOS**：通过 Accessibility API（AXUIElement）检测当前获得焦点的前台 App，提取 Xcode / VS Code / iTerm2 当前选中的代码文本或终端输出。
  - **Windows**：通过 UI Automation 与 Win32 API 获取当前激活窗口句柄与焦点编辑控件选区；针对 VS Code / Cursor，优先通过轻量进程间本地 IPC 探针直连。
  - **用户体验**：浮窗右下角动态显示当前激活应用标签（如 `[Connected to: VS Code - auth.ts:42-88]`）；提问直接输入 `重构这段代码支持缓存`，墨子自动将前台选区代码作为隐式上下文注入。

##### 2.3 Canvas 双栏交互式画板（Interactive Canvas & Artifacts）
- **交互形态**：当任务产出包含核心代码、设计文档或脚本重构时，桌面端支持从单栏对话流平滑扩展为“左右双栏 Canvas”。
  - **左栏**：精简对话流与 Agent 思考链（Thinking Process）。
  - **右栏**：全功能 Monaco Editor 画板，支持直接手动打字编辑。
- **Canvas 原地靶向操作（In-line Actions）**：
  - 选区重构：在右侧画板中高亮任意 5 行代码，悬浮弹出快捷菜单：`[重构逻辑]`、`[添加类型注解]`、`[补充行内注释]`、`[查找性能隐患]`，AI 直接在画板内做局部就地修改，无需重新输出完整文件。
  - 版本滑块（Time Machine Slider）：在画板顶部提供时间轴滑动条，用户可自由对比并一键回退到任一历史轮次的生成快照。

##### 2.4 全双工低延迟实时语音伴随（Real-time Native Voice Companion）
- **场景**：开发者双手敲键盘或阅读复杂架构时，通过自然口语直接与墨子对话讨论。
- **技术方案**：
  - 渲染进程通过 Web Audio API 捕获麦克风流，集成轻量级客户端 VAD（Silero VAD WebAssembly），实现静音自动截断与自由打断（Barge-in）。
  - 对接支持流式 Audio In/Out 的 Provider（如 OpenAI Realtime API 或本地 Whisper + Piper TTS）。
  - 语音模式下桌面端自动切换至极简波形球伴随 UI，识别出的转录文本实时同步写入会话历史。

##### 2.5 贴边吸附与置顶伴随模式（Sticky Floating Companion）
- 桌面端支持一键切入“伴随 Mini 模式”（`Ctrl+Shift+M`）：
  - 窗口缩略为宽度 360px 的竖条，自动吸附在主显示器左侧或右侧边缘。
  - 设置 `alwaysOnTop: true`，半透明背景，不抢占键盘焦点。
  - 动态展示：当前步骤进度环、实时 Token 计数条、工具执行脉冲、以及可点击的**一键批准/拒绝浮动胶囊**。

#### 3. 关键契约与接口

```typescript
// packages/shared/src/companion-types.ts

export interface ActiveAppContext {
  appName: 'VS Code' | 'Cursor' | 'Xcode' | 'Terminal' | 'iTerm2' | 'Unknown';
  windowTitle: string;
  activeFilePath?: string;
  selectedText?: string;
  cursorPosition?: { line: number; character: number };
  capturedAt: number;
}

export interface CanvasDocument {
  id: string;
  sessionId: string;
  title: string;
  language: string;
  content: string;
  version: number;
  history: Array<{
    version: number;
    timestamp: number;
    content: string;
    patchDescription: string;
  }>;
}

export interface VoiceStreamEvent {
  type: 'speech_started' | 'speech_stopped' | 'transcript_partial' | 'audio_chunk';
  audioBase64?: string;
  text?: string;
}
```

---

## 三、架构演进与跨模块契约

结合六大方向的演进，墨子的工程包体系进一步升级扩展：

```
packages/
  shared/           # 增补 LSP、测试分析、Workflow、Skills、Companion/Canvas 契约
  code-intel/       # [新增] LSP 客户端适配 + Tree-sitter 轮廓提取
  test-runner/      # [新增] 结构化测试框架适配器与错误提取
  workflow/         # [新增] DAG 工作流编排器与竞速调度
  skills/           # [新增] 技能加载、模式匹配与联邦规则管理
  core/             # 扩展 AgentEngine、ContextManager、Supervisor、自愈驱动
  tools/            # 挂载新内置工具集（LSP、测试、画板）
  protocol/         # 增补 Daemon / Companion / Canvas IPC 通道契约
  desktop/          # [重大升级] 全局浮窗、Work with Apps 探测、Canvas 画板、语音流
apps/
  cli/              # 增补 daemon 命令族与 skill 命令族
  vscode-extension/ # [新增] VS Code 官方伴侣插件工程
```

---

## 四、里程碑规划与任务执行清单 (M6 ~ M8)

### 里程碑总览

| 里程碑 | 核心目标 | 预估交付物 |
|--------|----------|------------|
| **M6 语义感知与测试闭环** | 落地代码语义（LSP/Tree-sitter）与结构化测试驱动/自愈 | `@mozi/code-intel`, `@mozi/test-runner`, 4 个语义工具, 自愈 Loop |
| **M7 技能生态与工作流跃迁**| 落地标准 Skills 引擎、规则联邦与 DAG/竞速工作流 | `@mozi/skills`, `@mozi/workflow`, Worktree 竞速, 智能路由 |
| **M8 桌面伴侣与 IDE 旗舰体验** | 彻底对齐最新 ChatGPT 桌面端交互体验，发布 IDE 插件与常驻服务 | 全局浮窗(Alt+Space), Work with Apps, Canvas 画板, 实时语音, VS Code 插件 |

---

### M6 语义感知与测试闭环（详细任务清单）

#### T1.1 代码语义抽象与 Tree-sitter 集成 (`@mozi/code-intel`)
- [ ] 创建 `packages/code-intel` 包骨架与 tsconfig 配置
- [ ] 集成 `web-tree-sitter` 支持主流语言（TS/JS, Python, Go, Rust）语法树解析
- [ ] 实现 `extractOutline(code, language)` 生成紧凑符号树大纲
- [ ] 导出工具 `code_outline` 并接入 `@mozi/tools`

#### T1.2 LSP 客户端桥接器
- [ ] 实现通用 `LspProcessManager`（stdio 传输的语言服务器生命周期管理）
- [ ] 封装常用语言服务器探针（`typescript-language-server`, `pyright`, `gopls`）
- [ ] 实现 `lsp_definition`, `lsp_references`, `lsp_hover_type` 三项原生工具
- [ ] 在 `PolicyEngine` 中配置语义查询工具的免审批安全级别（safe 级别）

#### T2.1 结构化测试结果提取器 (`@mozi/test-runner`)
- [ ] 创建 `packages/test-runner` 包
- [ ] 实现 Vitest / Jest 的 JSON / 输出解析适配器
- [ ] 实现 Pytest / Go test 解析适配器
- [ ] 实现输出截断策略：仅保留失败用例的堆栈和断言 Diff，忽略通过日志

#### T2.2 测试自愈闭环工具 `run_tests` & `repair_mode`
- [ ] 实现 `run_tests` 工具，支持指定测试路径及 `--affected` 仅测受改动影响文件
- [ ] 在 `AgentEngine` 中集成自愈模式逻辑：测试未通过时注入结构化错误提示并自动触发修复
- [ ] 增加单测套件验证：覆盖测试失败解析、受影响测试计算与闭环自愈

---

### M7 技能生态与工作流跃迁（详细任务清单）

#### T3.1 技能引擎规范与加载器 (`@mozi/skills`)
- [ ] 创建 `packages/skills` 包
- [ ] 实现 `.mozi/skills/**/*.md` 与 `~/.mozi/skills/**/*.md` frontmatter 解析与校验
- [ ] 实现意图匹配器（Intent Matcher）：按用户输入自动召回最匹配技能
- [ ] 实现基于路径通配符的 Rules 联邦规则注入（`.mozi/rules/*.md`）

#### T3.2 技能 CLI 与交互管理
- [ ] CLI 增加 `mozi skill list` / `mozi skill info <id>` / `mozi skill new` 命令族
- [ ] 桌面端设置页增加「技能管理」视图，支持一键启闭与参数配置

#### T4.1 DAG 任务流水线 (`@mozi/workflow`)
- [ ] 创建 `packages/workflow` 包
- [ ] 设计 Workflow Schema（YAML / JSON 定义阶段、输入输出映射、门禁检查）
- [ ] 实现拓扑排序求解器与异步执行器
- [ ] 集成人工审批门禁点（`stage.approval.required` 契约）

#### T4.2 投机并行竞速（Speculative Multi-Draft）
- [ ] 基于现有 `git worktree` 机制实现多分支隔离运行环境
- [ ] Supervisor 扩展 `race(scenarios: TaskScenario[])` 方法，并发启动候选子智能体
- [ ] 实现裁决器（Arbitrator）：依据单测通过率与代码覆盖度自动选择优胜分支并合并

---

### M8 桌面伴侣与 IDE 旗舰体验（详细任务清单）

#### T5.1 全局伴侣浮窗与系统快捷唤起 (`packages/desktop`)
- [ ] 实现透明无边框窗口 `CompanionWindow`（置顶、阴影、居中呼出、平滑淡入淡出动画）
- [ ] 注册全局热键（Windows `Alt+Space`, macOS `Option+Space`）
- [ ] 紧凑交互组件 `QuickPromptBar.tsx`：快速提问、截图捕获、模型切换与 Esc 隐藏

#### T5.2 跨应用协同感知 (Work with Apps)
- [ ] 实现 `packages/desktop/src/main/app-connector/` 模块
- [ ] 集成 macOS Accessibility 探测器与 Windows UI Automation 适配器
- [ ] 实现自动捕获 VS Code / Cursor / Terminal 选区文本与激活文件名
- [ ] 浮窗内渲染当前互联应用标签，提问时作为动态上下文自动拼装入 `RunInput`

#### T5.3 Canvas 交互式双栏画板
- [ ] 在桌面端渲染进程实现 `CanvasLayout.tsx`（左侧流式对话，右侧 Monaco 画板）
- [ ] 画板支持独立代码态保存、版本时间轴回退（Time Machine Slider）
- [ ] 实现选区内联菜单（In-line Action Menu）：选中代码弹出重构/批注/解释按钮
- [ ] 实现局部 Patch 应用器：仅更新选中的几行代码，不影响画板其余内容

#### T5.4 实时语音流式交互 (Voice Mode)
- [ ] 引入客户端轻量 VAD（WebAssembly 离线静音检测与断句）
- [ ] 桌面端增加双向音频流传输通道 `voice:audioChunk`
- [ ] 实现全双工打断逻辑（用户开口即静音正在播报的 TTS）
- [ ] 桌面端增加极简语音球动画组件 `VoiceOrb.tsx`

#### T5.5 常驻守护服务与 VS Code 扩展
- [ ] CLI 增加 `mozi daemon start`，建立本地命名管道/TCP 监听，复用 `@mozi/protocol`
- [ ] 脚手架工程 `apps/vscode-extension`，实现与守护进程的长连接与心跳
- [ ] VS Code 侧边栏内嵌 Webview 会话，提供选区右键上下文菜单（解释/重构/修复/单测）

---

## 五、技术决策与风险防护

1. **桌面伴侣与性能开销**：
   - 伴侣浮窗采用**单实例隐藏预热机制**（Hide 而非 Destroy），确保全局热键呼出延迟在 100ms 以内。
   - `Work with Apps` 仅在用户呼出浮窗或显式点击「连接」瞬间进行一次轻量瞬态探测，严禁后台持续轮询屏幕或击键，保护用户隐私与系统资源。
2. **Canvas 状态与会话同步**：
   - Canvas 画板内容视为特殊的结构化 Artifact，状态变更通过 `@mozi/protocol` 的 `canvas:update` 实时落盘，并挂载于当前会话的快照链中，支持离线持久化与历史恢复。
3. **依赖隔离与平滑降级**：
   - 语言服务器（LSP）与语音 VAD 均设计为**渐进增强（Progressive Enhancement）**模式：若环境未配置对应编译器或语言服务，平滑降级至现有轻量 grep/glob 与文本模式，绝不让底层功能缺失阻碍主流程。

---

> 墨子 Mozi 团队 · 规划待排期执行
