# DSH Plugins

一组为 **DeepSeek Harness（DSH）** 编写的本地插件：把侧边栏浏览器交给 Agent、把会话统计放进右侧卡片、加入持久记忆、回合末下一步卡片、Claude Code 风格的输入框 ghost suggestion，以及 Windows 后台桌面操作。

> 个人实践整理，不是 DeepSeek 官方项目。插件基于当前 DSH Desktop 的公开插件接口编写；DSH 升级后若接口变化，请先运行各插件测试并查看各自 README。

## 插件一览

| 目录 | 包名 | 作用 | 平台/前置条件 |
|---|---|---|---|
| `sidebar-browser-agent` | `@local/dsh-sidebar-browser-agent` | 给 Agent 增加 `browser` 工具，直接操作**发起调用的会话自己的右侧浏览器**（Electron `<webview>`）；支持 snapshot / click / fill / press / evaluate / screenshot / 前进后退刷新，后台会话也能用。同时让右侧文件预览在同一会话内只保留一个文件标签并复用。 | DSH Desktop；依赖右侧栏浏览器的 Electron webview。 |
| `session-stats-cards` | `@local/dsh-session-stats-cards` | 把输入框下方的统计移到右侧会话面板，拆成独立卡片：上下文占用、性能与用量（生成速度 / Token / 缓存命中）。 | DSH Desktop；右侧会话面板展开时可见。 |
| `dsh-memory` | `@local/dsh-memory` | 独立持久记忆：用户 / 项目 / 本地作用域、长期指令、Markdown 主题、自动生成的 `MEMORY.md` 索引、`memory_*` 工具、`/memory` 命令及整页管理 UI。 | 不依赖 Mnemon；数据默认保存在本机 `~/.dsh/dsh-memory`。 |
| `dsh-wrap-up` | `@local/dsh-wrap-up` | 回合末尾 wrap-up 卡片：模型调用 `wrap_up` 后展示简短总结、一个待确认问题和 1–2 个下一步按钮，点击按钮即发送对应下一轮消息。 | 需要在对话中让模型使用 `wrap_up` 工具；完整正文不会被打断。 |
| `dsh-turn-suggestions` | `@local/dsh-turn-suggestions` | 每轮正常回复结束后，在空输入框中生成一条灰色斜体下一步建议；按 **Tab** 或 **→** 接受为可编辑草稿，再按 **Enter** 才发送。 | 需要配置辅助模型或保持 DSH 默认辅助模型可用。 |
| `dsh-cua-background` | `@local/dsh-cua-background` | Windows `computer-use` 严格后台模式：不激活/置前窗口，不移动系统鼠标、不发送系统键鼠输入；保留后台窗口消息、只读 UIA 和截图，并拦截可能导致目标应用自行激活的 UIA 写操作。 | **仅 Windows**；需禁用内置 `cua-windows`，再启用本插件；依赖当前 DSH 内置 `dsh-cua-windows` 布局。 |

## 安装

### 方式一：在 DSH 界面安装（推荐）

1. 从本仓库的 **Releases** 下载 `dsh-plugins-v0.1.1.zip` 并解压。
2. 打开 DSH 的 **插件 → 添加插件 → 本地插件包**，逐个选择需要的插件目录，例如：
   - `dsh-plugins/dsh-memory`
   - `dsh-plugins/dsh-wrap-up`
   - `dsh-plugins/sidebar-browser-agent`
3. 安装后在插件页确认它们处于启用状态。
4. `dsh-cua-background` 需要额外切换内置 provider：先禁用内置 `cua-windows`，再启用 `include:dsh-cua-background`。若出现问题，可禁用本插件并重新启用内置 `cua-windows` 回滚；本项目不修改 DSH 的 `app.asar`。

### 方式二：让 DSH Agent 安装

把解压后的目录路径告诉 DSH，并要求它使用 `plugin_manager`：

```text
plugin_manager install_bundle target="<解压目录>\dsh-plugins\dsh-memory"
plugin_manager set_plugin target="include:dsh-memory" enabled=true
```

其它插件同理，把包名和目录替换即可。`dsh-cua-background` 的启用/回滚步骤见其 [README](dsh-cua-background/README.md)。

> 安装或替换本地插件后，若界面没有立即更新，可刷新/重载 DSH 窗口，或先用 `plugin_manager set_plugin` 禁用再启用对应插件。

## 每个插件怎么用

### 侧边栏浏览器自动化 + 单文件预览标签

- 启用后在任意会话直接使用 `browser` 工具（模型工具列表里可见）。
- 工具操作的是**该会话自己的**右侧浏览器标签：不会切换你正在看的会话，也不会为了后台调试自动跳回浏览器标签或展开侧栏。
- 快速示例：
  ```json
  {"action":"open","url":"http://127.0.0.1:5173"}
  {"action":"snapshot"}
  {"action":"click","ref":"e3"}
  {"action":"fill","ref":"e4","text":"hello"}
  {"action":"screenshot"}
  ```
- 截图保存在 `~/.dsh/browser-agent/screenshots/`。目标会话在后台隐藏时，截图会临时让该会话的右侧浏览器面板以近似不可见、不拦截鼠标事件的方式参与合成，完成或失败后都会恢复状态。
- `snapshot` 返回的元素引用只在当前页面快照有效，页面导航/交互后请重新 snapshot。
- 需要桌面窗口右侧栏的 Electron `<webview>`；纯 Web 版没有该能力。
- 安全：浏览器桥只监听 `127.0.0.1:37821-37828`，每次启用生成临时随机令牌；页面通过 DSH 已认证的连接 RPC 取得令牌，不在源码或仓库中保存固定密钥。

### 会话统计卡片

- 启用后，输入框下方的旧统计栏隐藏，右侧会话面板显示“上下文占用”和“性能与用量”卡片。
- 若右侧正好打开了文件/浏览器等标签页，会话面板需收起右侧栏才会显示；把鼠标移到顶部对应按钮即可切换。

### DSH Memory

- 首次使用时可在左侧导航打开 **记忆** 页面，切换“用户 / 项目 / 本地”作用域，新建、编辑、删除、搜索、筛选主题，编辑长期指令和运行时配置。
- 模型侧工具：`memory_search`、`memory_read`、`memory_save`、`memory_delete`；命令：`/memory`、`/memory on|off`、`/memory search <关键词>`、`/memory path [user|project|local]`。
- 数据只写本机 `~/.dsh/dsh-memory`（Markdown 为唯一真源，`MEMORY.md` 是自动生成的索引）；不依赖也不自动迁移 Mnemon 旧数据。首次启用前若曾使用 Mnemon，可在插件页禁用 `dsh-mnemon`，旧数据会保留。
- 敏感凭据会被拦截；不要把密钥、密码写进记忆主题。

### Wrap-up 卡片

- 启用后模型获得 `wrap_up` 工具。适合在完成一项任务、准备交付或需要用户做决定的回合末尾调用：
  ```json
  {
    "recap": "已完成接口实现并跑通测试。",
    "ask": "现在发布，还是先看完整 diff？",
    "actions": [
      {"label": "现在发布", "message": "现在发布。"},
      {"label": "先看 diff", "message": "先给我看完整 diff。"}
    ]
  }
  ```
- 卡片显示在回复末尾，**不会替换/截断正文**；点击按钮会通过正常会话接口发送 `message`，作为下一轮用户消息。
- 只在正常完成的回合、且卡片与当前回合匹配时显示；切换会话、新一轮开始或已发送后不会重复显示。
- 只有模型主动调用工具时才生成，不额外调用辅助模型。

### Ghost 下一步建议

- 回复完成后，空输入框会出现一条灰色斜体建议；它有且只有一条。
- 按 **Tab** 或 **→** 接受为可编辑草稿；接受后再按 **Enter** 才会发送。未接受前按 Enter 不会发送建议。开始输入或添加附件会关闭本次建议。
- 建议内容会调用辅助模型生成，请在 DSH 的“设置 → 模型”确认辅助模型可用；也可在插件设置页单独覆盖模型。
- 提示：生成建议会消耗一次辅助模型调用；不需要时可以在插件页禁用本插件。

### CUA 后台桌面操作

- Windows DSH Desktop 使用。启用前请按 `dsh-cua-background/README.md` 禁用内置 `cua-windows`，否则两个 provider 会争用 `dsh-cua`。
- 支持后台窗口消息、只读 UIA、截图、后台鼠标/键盘（窗口消息投递）。`activate`/`show`/`launchApp` 与 `invoke`/`setValue`/`performAction`/`selectText` 都会被拒绝；`paste`/`scroll` 明确不支持，`typeText` 仅支持可打印 ASCII/Tab/换行，`useSystemInput: true` 会被拒绝。
- UIA 写操作运行在目标应用的 UI Automation provider 中，应用可能借机恢复最小化窗口或激活自身，因此严格后台模式不再允许。若某个操作已经发出且回复显示前台变化，工具返回 `BACKGROUND_FOCUS_CHANGED`。
- 部分 UWP/WPF/WinUI/Chromium 控件会忽略后台输入；请改用后台键鼠触发（若有效）、只读 `getState`/`listActions`，或请用户操作，不要声称可通过已屏蔽的 UIA 写操作完成。
- 内置 `dsh-cua-windows` 升级后，可能需要用 `dsh-cua-background/scripts/build-windows-provider.cjs` 重新生成适配文件；脚本和步骤见该插件 README。

## 开发与测试

在仓库根目录运行：

```bash
node --test dsh-cua-background/tests/background-channel.test.mjs
node --test dsh-memory/tests/core.test.mjs dsh-memory/tests/host.test.mjs
node --test dsh-turn-suggestions/tests/helpers.test.mjs
node --test dsh-wrap-up/tests/*.test.mjs
```

语法检查（在对应目录执行 `node --check` 检查 `index.js`、`client.js` 与 `lib/*.js`）。修改本地插件后，在 DSH 中重新启用插件并刷新窗口进行验收；`dsh-wrap-up` 与 `dsh-memory` 还包含 Host 侧行为测试。

## 隐私、安全与已知限制

- 本仓库不包含 API Key、账号密码或个人路径；发布前已清理开发机绝对路径。
- 记忆数据只保存在本机 `~/.dsh/dsh-memory`；浏览器自动化通过仅本机回环地址和临时令牌工作。
- `dsh-turn-suggestions` 会把必要对话上下文发送给所配置的辅助模型提供方；`dsh-wrap-up` / 记忆工具等由模型生成或读取的内容也会按 DSH 正常模型调用链路发送给当前模型提供方。使用前请了解 DSH 与模型提供方的数据策略。
- DSH 插件接口为本地插件接口而非稳定公共 SDK；升级 DSH 后可能需按报错更新 `cordis.patch.yml`、Host/Client 注入点或重新生成 provider。请保留本机可回滚的 profile（禁用插件即可回退）。
- 对话内容可能包含敏感信息，使用 `dsh-turn-suggestions`、`dsh-wrap-up` 或记忆功能前请自行评估。

## 发布

版本标签与压缩包由仓库维护者构建：

```bash
node scripts/pack-release.mjs v0.1.1
```

脚本要求工作区干净，基于当前 Git 提交生成 `dist/dsh-plugins-v0.1.1.zip` 与 `dist/SHA256SUMS.txt`，再上传到 GitHub Releases。

## 许可证

本项目使用 MIT License，详见 [LICENSE](LICENSE)。其中 `dsh-cua-background/lib/windows-provider.js` 派生自 `@deepseek-ai/dsh-cua-windows`（MIT），归属与许可见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 及 `dsh-cua-background/LICENSE`。
