# DSH 独立记忆系统插件设计（对标 Claude Code）

- 日期：2026-12-28
- 状态：待用户审阅
- 插件包名：`@local/dsh-memory`
- 目标运行环境：DeepSeek Harness `0.4.0-rc.1`（desktop profile）

## 1. 背景与目标

用户希望开发一套自己的 DSH 记忆系统插件，参考 Claude Code 的公开记忆机制，并在完成后替代当前已安装的 `dsh-mnemon`（保留其历史数据，不删除）。

本插件采用独立新插件路线，不依赖 Mnemon 的 SDK、运行时或数据目录。

### 1.1 第一版目标

1. 提供两层记忆模型：
   - **指令层（always-on）**：用户明确写下的长期规则和偏好，每轮进入模型上下文；
   - **自动记忆层（Auto Memory）**：模型在对话中自动积累的持久经验，按主题保存为 Markdown，只常驻加载索引，主题正文按需读取。
2. 支持三层作用域：用户全局、项目级（同一 Git 仓库的 worktree 共享）、本地覆盖（当前工作副本隔离）。
3. 自动写入为主，同时支持用户显式要求“记住”。
4. 常驻注入索引（默认每作用域 200 行或 25KB，先到者），主题按需读取，提供本地关键词检索。
5. 提供 `/memory` 命令、左侧主导航“记忆”整页工作台和设置页入口。
6. 直接在 desktop profile 替代 `dsh-mnemon`，不删除、不修改 Mnemon 的任何数据。

### 1.2 第一版非目标

- 向量嵌入 / 语义向量检索；
- 云端 Provider、跨设备同步、团队远端共享；
- 企业托管策略 / Managed policy；
- 自动迁移 Mnemon 旧记忆（后续可单独做迁移脚本）；
- 修改 DSH session 事件日志作为记忆存储。

### 1.3 参考的 Claude Code 官方机制

参考文档：

- 官方记忆文档：<https://code.claude.com/docs/en/memory>
- 子代理持久记忆章节：<https://code.claude.com/docs/en/sub-agents.md#enable-persistent-memory>

与官方一致或有意对齐的点：

- 指令与自动记忆分离；
- Auto Memory 四类：`user`、`feedback`、`project`、`reference`；
- `MEMORY.md` 索引常驻，只加载前 200 行或 25KB（先到者）；
- 主题文件按需读取；
- 不保存代码库可推导事实、短期进度、敏感信息；
- 索引用量达到 80% 时告警，超过上限时截断注入，保存仍可成功写入但返回需要精简/合并的提示。

## 2. 记忆模型与磁盘布局

### 2.1 与 DSH 内置能力的分工

DSH 已经自带加载工作区里的 `AGENTS.md` / `CLAUDE.md`。本插件**不重复注入项目规则**，避免同一段规则重复出现。分工：

| 层 | 来源 | 加载方 |
|---|---|---|
| 项目规则 | 仓库内 `AGENTS.md` / `CLAUDE.md` | DSH 内置；插件仅在管理界面只读展示/跳转 |
| 用户级指令 | `~/.dsh/dsh-memory/user/INSTRUCTIONS.md` | 本插件，每轮注入 |
| 本地覆盖指令 | `~/.dsh/dsh-memory/local/<worktree-key>/INSTRUCTIONS.md` | 本插件，每轮注入，优先级最高 |
| 自动记忆（用户/项目/本地） | `topics/*.md` 与生成的 `MEMORY.md` | 本插件，注入索引，主题按需读取 |

优先级：本插件注入的用户/项目/本地记忆按 `local > project > user` 排列，更具体作用域优先；仓库内 `AGENTS.md` / `CLAUDE.md` 仍由 DSH 原有机制加载，不改变其优先级。当前用户消息始终优先于记忆中的历史内容。

### 2.2 目录结构

所有数据放在独立目录 `~/.dsh/dsh-memory/`，不触碰 `~/.mnemon`、`~/.dsh/.dsh-memory` 或未来可能出现的其他记忆目录：

```text
~/.dsh/dsh-memory/
├─ config.json                  # 运行时配置
├─ user/
│  ├─ INSTRUCTIONS.md           # 用户级长期指令
│  ├─ MEMORY.md                 # 该作用域索引（自动生成，可重建）
│  └─ topics/
│     ├─ user_role.md
│     ├─ feedback_testing.md
│     └─ reference_docs.md
├─ projects/
│  └─ <repo-key>/
│     ├─ MEMORY.md
│     └─ topics/
│        ├─ project_architecture.md
│        └─ feedback_code_style.md
├─ local/
│  └─ <worktree-key>/
│     ├─ INSTRUCTIONS.md
│     ├─ MEMORY.md
│     └─ topics/
├─ index/                       # 派生 JSON 索引（可删除重建，不存真相）
└─ .trash/                      # 删除主题时归档以便人工恢复
```

### 2.3 作用域标识

- `<repo-key>`：
  - 在 Git 仓库内时取 Git common dir 的规范化绝对路径（例如通过 `git rev-parse --git-common-dir` 或等价逻辑），保证同一仓库所有 worktree 共享项目级记忆；
  - 非 Git 目录回退为当前工作目录规范化绝对路径；
  - 键本身使用哈希后的短 ID（避免 Windows 路径长度/大小写问题），哈希短 ID 到原始路径的映射保存在 `index/scopes.json`（派生数据，可重建）。
- `<worktree-key>`：按当前 working directory 的规范化绝对路径区分，确保本地作用域只在当前工作副本生效。
- 工作目录从 DSH 当前 agent 的 session header 获取，不依赖进程 cwd。

### 2.4 Markdown 格式

#### 主题文件

每个主题文件是 UTF-8 Markdown，带 YAML frontmatter：

```markdown
---
name: feedback_testing
description: 用户偏好先跑失败测试再改实现
type: feedback
modified: 2026-12-28T22:00:00.000Z
---

先写/运行失败测试，再修改实现；禁止只跑 happy path。
```

- `name`：主题稳定标识（`[a-z0-9][a-z0-9_-]*` 规范化，冲突时提示）；用于索引展示和工具定位。
- `description`：一行摘要，出现在 `MEMORY.md` 索引中。
- `type`：`user | feedback | project | reference`。
- `modified`：ISO 8601 时间，由插件在保存时写入。
- 正文为自由格式 Markdown；建议简短、单一主题。

#### 索引文件 `MEMORY.md`

`MEMORY.md` 是由插件根据 `topics/` 自动生成的派生 Markdown（但放在记忆目录内，方便用户查看）：

```markdown
# Memory Index

- [feedback_testing](topics/feedback_testing.md) — 用户偏好先跑失败测试再改实现
- [user_role](topics/user_role.md) — 用户是后端工程师
```

- 按类型与名称稳定排序，保证输出确定、便于 diff。
- 主题文件是唯一真相源；`MEMORY.md` 任何手工改动都会在下一次重建时被覆盖。
- 索引生成后若达到预算的 80% 先告警；超过 200 行或 25KB：注入时只取前 200 行或 25600 字节（先到者）并附警告；保存工具仍成功写入主题，但返回警告要求合并/精简主题。
- 删除/重命名主题后索引同步重建；不存在孤立索引条目。

#### 指令文件

- `INSTRUCTIONS.md` 是用户明确编写的长期规则/偏好，不强制 frontmatter，直接写入正文即可。
- 用户级和本地级每轮注入；项目级规则继续只由 DSH 内置加载仓库 `AGENTS.md` / `CLAUDE.md`。

## 3. 写入、召回、注入与预算

### 3.1 Host 提供给模型的工具

模型可用 4 个工具（Host `tools.register`）：

1. `memory_search`
   - 输入：`query`（必填）、`scope?`（`user|project|local|all`，默认 `all`）、`type?`、`limit?`（默认配置 10）。
   - 输出：相关主题列表，包含作用域、主题名、描述、文件路径、命中片段、修改时间、得分。
   - 排序：本地关键词索引相关度 + 最近修改时间轻微加权；结果截断到 `limit`。
2. `memory_read`
   - 输入：`scope`、`name`。
   - 输出：主题文件全文（含 frontmatter）。
   - 只允许读取记忆根目录下合法作用域的 `.md` 文件。
3. `memory_save`
   - 输入：`scope`、`type`、`name`、`description`、`content`。
   - 行为：规范化并校验 name/type/description；已有同名主题则更新正文与 `modified`；否则新建；编码后全文超过 `maxTopicBytes` 时拒绝并返回错误；原子写入并重建索引。
   - 输出：保存结果、最终路径、文件字节数、该作用域索引行数/字节数；若索引超限附加警告。
4. `memory_delete`
   - 输入：`scope`、`name`。
   - 行为：将指定主题移动到 `.trash/<scope>/<timestamp>-<name>.md` 归档，再重建索引。工具描述中提示模型仅在确认过期/错误时使用，优先 `memory_save` 更新。

模型不能通过工具任意读写任意路径；所有路径由 scope resolver 解析并在根目录内校验。
`project` / `local` 作用域在无法解析当前会话工作目录时返回明确错误；`user` 作用域始终可用。

### 3.2 自动写入规则

模型在系统提示注入的记忆规则指导下，自动判断是否保存：

- 四类记忆：
  - `user`：用户角色、长期偏好、跨项目约定；
  - `feedback`：用户纠正、确认过的做法；
  - `project`：项目决策、架构约束、进行中的目标；
  - `reference`：外部文档、接口、资料入口。
- 自动积累为主；用户显式说“记住……”或 `/memory` 管理时也可写入。
- 不写入：
  - 代码库可直接推导的事实、git 历史；
  - 临时调试过程/进度、一次性任务状态；
  - 敏感凭据（API key、密码、私钥、token 等）；
  - 已被 `AGENTS.md` / `CLAUDE.md` 覆盖的内容。
- 写入前优先 `memory_search` 查重/查旧，更新已有主题而不是新建重复主题；过期内容更新或删除。
- 默认作用域：
  - 跨项目稳定偏好/用户画像 → `user`；
  - 项目约定、架构决策、项目状态 → `project`；
  - 当前工作副本特定/临时环境偏好 → `local`；
  - 用户显式“记住”但未指定作用域：在仓库内默认 `project`，否则默认 `user`。

### 3.3 注入格式与预算

每轮模型步骤由 Host 通过 `ctx.systemPrompt.section` 动态组装一个 `dsh-memory` section：

1. 用户级 `INSTRUCTIONS.md`、本地 `INSTRUCTIONS.md`（带来源标签和优先级说明），受 `instructionBudgetBytes` 限制（默认 16KB，超出截断并警告）。
2. 用户 / 项目 / 本地三个作用域的 `MEMORY.md` 索引：
   - 每个索引默认最多前 **200 行或 25600 字节**（先到者），与 Claude Code Auto Memory 官方默认值一致；
   - 超出时只注入截断后的内容，并附加“索引已截断，请合并/精简主题”的提示；
   - 索引按用户 → 项目 → 本地顺序排列，标注作用域。
3. 简短使用规则：何时 search/save、四类记忆、不保存敏感信息、作用域默认规则、`local > project > user`。

正式格式示意：

```text
[DSH MEMORY — user instructions]
...

[DSH MEMORY — user index]
...

[DSH MEMORY — project index]
...

[DSH MEMORY — local instructions]
...

[DSH MEMORY — local index]
...

[DSH MEMORY — rules]
- ...（短规则）
```

- 记忆内容作为历史数据呈现；当前用户指令优先。
- 注入由 `assemble` 时动态读取，支持在会话中直接编辑文件后下一轮生效。
- 主题正文不注入；模型用 `memory_search` / `memory_read` 按需读取。

### 3.4 检索设计

- 本地关键词索引为派生 JSON（存放在 `index/`）：
  - 英文按词元（小写、简单停用词过滤）；
  - 中文按二元组（bigram）+ 原文短语匹配；
  - 每个主题记录 name、description、type、scope、path、mtime、size、tokens、snippet 等；
  - 搜索得分：字段权重（name/description > body）+ 词元命中 + 最近修改轻微加权；
  - 返回片段限制在约 400 字符，避免把大段内容带入上下文。
- 索引维护：启动时/每轮 assemble/tool 调用前按 mtime+size 检查，必要时增量更新；索引缺失或损坏可自动完整重建。
- 派生索引不承载任何唯一信息；删除 `index/` 不影响记忆内容。

## 4. `/memory` 命令与可视化管理

### 4.1 `/memory` 全局命令（`ctx.commands.register`）

- `/memory`：输出文本摘要：自动记忆开关状态、各作用域目录、索引行数/字节数、最近主题、使用提示。
- `/memory on` / `/memory off`：打开/关闭自动记忆（写入 `config.json`，即时生效于后续步骤）。关闭时不再注入用户/项目/本地 Auto Memory 索引与模型使用规则，也不再向模型暴露 `memory_search`/`memory_read`/`memory_save`/`memory_delete` 工具；用户级/本地 `INSTRUCTIONS.md` 仍注入；`/memory` 管理命令和 UI 仍可显式读写/开关。
- `/memory search <关键词>`：执行关键词搜索并返回与工具相同的摘要结果。
- `/memory path [user|project|local]`：输出对应作用域目录路径，便于直接打开文件编辑。
- 命令返回文本（CommandResult success/error），不依赖前端命令直开面板的未公开能力。

### 4.2 左侧主导航工作台 + 插件设置页

两份入口复用同一个前端 `MemoryWorkspace` 组件（设置页与整页工作台使用同一视图）：

- **左侧主导航“记忆”整页工作台**（`main` + `sidebar.panellist` slot，独立进度）：
  - 作用域切换：用户 / 项目 / 本地；
  - 主题列表：固定表头的可滚动表格（名称、类型徽章、摘要、大小、更新时间、操作），支持关键词/类型筛选、每页 10/20/50/100 条分页与空态；
  - 查看、新建、编辑、删除主题（直接写回 Markdown）；
  - 编辑用户级/本地 `INSTRUCTIONS.md`；
  - 查看项目规则 `AGENTS.md` / `CLAUDE.md` 并跳转（只在 UI 展示其存在，注入由 DSH 内置负责）；
  - 自动记忆总开关；
  - 当前索引用量（行数 / 字节 / 预算）、截断状态；
  - “重建索引”按钮和“打开数据目录”按钮；打开目录走 DSH 官方客户端 API，若当前版本不可用则退化为展示并复制路径。
- **插件设置页“记忆”**：复用同一工作台视图，透传当前会话上下文。
- 会话界面右侧不再注册记忆卡片，避免占用会话面板。

### 4.3 客户端 ↔ Host 接口（逻辑契约）

Client 通过 DSH 官方插件客户端通信通道（Host RPC 或认证 Web 路由）调用以下逻辑接口；具体 API 名称在搭建插件骨架时用 `dsh-doc` 核对。所有接口按当前 session/workspace 解析作用域并校验权限：

- `status(sessionId?) -> { autoMemoryEnabled, scopes[], budgets, indexStats, warnings }`
- `list(scope, sessionId?) -> topics[] + instructionFiles[]`
- `read(scope, name, sessionId?) -> { meta, content }`
- `save(scope, { name?, description, type, content, create? }, sessionId?) -> { path, warnings }`
- `delete(scope, name, sessionId?) -> { ok }`
- `search(query, scope?, type?, limit?, sessionId?) -> results[]`
- `setAutoMemory(enabled)` / `updateConfig(partial)`（校验范围）
- `rebuildIndex(scope?)`

## 5. 配置与默认值

运行时配置 `~/.dsh/dsh-memory/config.json`，缺省值：

```json
{
  "autoMemoryEnabled": true,
  "indexBudgetLines": 200,
  "indexBudgetBytes": 25600,
  "indexWarnRatio": 0.8,
  "instructionBudgetBytes": 16384,
  "maxTopicBytes": 16384,
  "searchResultLimit": 10
}
```

- `config.json` 是唯一可写运行时配置；插件设置页与 `/memory` 命令经 Host 读写它，每次使用前按 mtime 重读以即时生效。插件 `config` schema 只提供同一套默认值供 DSH 展示，不再形成第二写入口。
- 项目规则（`AGENTS.md` / `CLAUDE.md`）预算和加载规则继续由 DSH 内置负责，本插件不设第二套限制。
- 配置非法时回退默认值并在状态中报告 warning，不阻塞会话。

## 6. 插件结构与模块职责

本地插件目录：`<repo>\dsh-memory\`

```text
dsh-memory/
├─ package.json              # dsh.bundle.patch + dsh.client 声明，包名 @local/dsh-memory
├─ cordis.patch.yml          # 插入插件条目
├─ index.js                  # Host 入口（委托 src/host 或 lib 模块）
 ├─ client.js                 # Client 入口：MemoryWorkspace UI / 主导航入口 / 设置页入口
├─ src/core/
│  ├─ paths.js               # scope resolver、repo/worktree key、目录创建
│  ├─ store.js               # Markdown/frontmatter 读写、原子替换、并发锁
│  ├─ indexer.js             # MEMORY.md 生成、行/字节截断、派生索引更新
│  ├─ search.js              # 分词、关键词索引与排名、snippet
│  ├─ guard.js               # 路径安全、敏感信息检测
│  ├─ prompt.js              # 注入文本拼装、预算应用
│  └─ memory.js              # 业务 API：status/list/read/save/delete/search/rebuild
├─ src/host/
│  ├─ tools.js               # 注册 memory_search/read/save/delete
│  ├─ commands.js            # 注册 /memory
│  └─ api.js                 # Host 给 Client 的逻辑接口绑定
├─ src/client/
│  ├─ MemoryWorkspace.tsx/js # 管理面板（主导航整页 + 设置页复用）
│  └─ styles.css / module    # 使用 DSH 主题 token
├─ docs/specs/2026-12-28-dsh-memory-design.md
└─ README.md
```

实现语言以本地插件可直接加载的最小构建为准（纯 ESM JS 或带轻量构建），不引入外部网络运行时依赖；测试使用 Node 内置 test/断言或项目已有测试工具。

Host 负责：作用域解析、文件系统、索引、工具、命令、prompt 注入与配置；Client 只负责展示和调用 Host 接口，不复制业务规则。

## 7. 安全与鲁棒性

- 路径安全：
  - 每个作用域根目录解析后使用 realpath 校验，禁止 `..` 穿越与越界符号链接；
  - 工具/API 只接受合法的 `.md` 主题或 `INSTRUCTIONS.md` 相对名，不接收任意绝对路径；
  - 非 Git 目录、找不到仓库根等异常有明确回退/错误信息。
- 写入安全：
  - 同作用域/同路径写入用串行队列锁；
  - `memory_save` 编码后内容超过 `maxTopicBytes` 时拒绝写入并返回错误，不静默截断；
  - 先写同目录临时文件再原子 rename，失败清理临时文件；
  - frontmatter 解析失败不阻塞其他文件，状态中报告损坏主题；缺目录自动创建。
- 敏感信息闸：
  - `memory_save` 与 UI 保存前做模式检测（私钥块、`sk-...`、AWS access key、GitHub token、Bearer、常见 `password/secret/token = ...` 赋值等）；
  - 命中默认拒绝写入并返回原因；允许记录“凭据存放位置/获取方式”但不得含值；
  - UI 编辑时给出同样警告；用户直接在外部编辑器修改文件由用户自行负责。
- 注入安全：
  - 记忆内容带上来源/作用域标签，并声明“记忆为历史数据，当前用户指令优先”，防止旧记忆覆盖当前要求或提示注入；
  - 注入有固定预算，索引截断有提示。

## 8. 验证计划

### 8.1 单元测试（核心模块）

- scope resolver：
  - Git worktree 共享同一 `repo-key`；
  - 非 Git 目录回退；
  - local 作用域按 working directory 隔离；
  - 目录不存在时自动创建；
  - 路径穿越/绝对路径/越界符号链接被拒绝。
- store：
  - frontmatter 解析/序列化、保存同名主题更新而非重复创建；
  - 超过 `maxTopicBytes` 的保存被拒绝；删除主题归档到 `.trash` 且索引同步移除；
  - 原子写入与并发保存；
  - 损坏文件跳过并报告。
- indexer：
  - 生成 `MEMORY.md` 条目；
  - 200 行 / 25KB 截断边界（恰好 200 行、200+1 行、字节超限）；
  - 超限 warning 不阻止保存；
  - 重建结果确定、可清理。
- search：
  - 英文分词、中文 bigram、字段权重、过滤、limit、snippet 截断。
- guard：
  - 典型敏感模式被拒绝，正常文本不误伤。
- config：
  - 默认值、非法配置回退、更新即时生效。

### 8.2 DSH 集成/端到端验证

- 在隔离的本地 profile / 新会话中安装插件，确认 Host 与 Client 加载、无错误日志；
- 验证注入内容在预算内且不重复注入 DSH 内置的 `AGENTS.md`/`CLAUDE.md`；
- 模型调用 `memory_search`/`memory_read`/`memory_save`/`memory_delete` 全链路；
- 修改文件后下一轮索引/内容即时生效；
- `/memory` 各子命令输出正确；`autoMemoryEnabled=false` 时索引/规则与记忆工具消失、INSTRUCTIONS 仍注入、显式 UI/命令读写仍可用；重新开启后恢复；
- 左侧主导航“记忆”整页与设置页入口：作用域切换、CRUD、索引重建、警告显示；
- 两个 worktree 共享项目记忆、local 作用域互不可见；无法解析工作目录时 project/local 返回明确错误，user 仍可用；
- 在桌面窗口不同会话切换下 UI 不抢焦点；
- 敏感信息保存被拒绝且不落盘；
- 索引 `index/` 删除后可自动重建。

### 8.3 切换与回滚

- 验证通过后在 desktop profile 启用 `@local/dsh-memory`；
- 禁用 `dsh-mnemon`（含其 bundle/entry），不删除、不移动其任何数据；
- 回滚只需禁用新插件并重新启用 `dsh-mnemon`，新插件数据目录保留；
- 旧 Mnemon 记忆不自动迁移；如后续需要，单独写迁移工具并先备份。

## 9. 实施顺序（设计批准后）

1. 搭建插件骨架（package.json、cordis.patch.yml、Host/Client 最小入口）。
2. 实现 core：paths、store、guard、indexer、search、prompt、memory 业务 API + 单元测试。
3. 注册工具、`/memory` 命令和 systemPrompt section；本地 profile 验证。
4. 实现 Client `MemoryWorkspace`、左侧主导航“记忆”整页与设置页入口；对接 Host 接口并验证。
5. 完善配置、敏感信息闸、错误处理、README。
6. 全面验证后在 desktop profile 启用并禁用 `dsh-mnemon`（保留数据）。

## 10. 待用户审阅的问题

- 是否批准本设计进入实现阶段？
- 是否同意第一版不自动迁移 Mnemon 旧记忆数据（仅保留旧数据，后续可单独迁移）？
