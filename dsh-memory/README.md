# DSH Memory（`@local/dsh-memory`）

一个受 Claude Code 持久记忆机制启发的 DeepSeek Harness 独立记忆插件，不依赖 Mnemon。

## 能力

- **两层记忆**
  - 长期指令：用户级、本地级 `INSTRUCTIONS.md`，常驻注入。
  - 自动记忆：用户级 / 项目级 / 本地级 Markdown 主题；模型只看到生成的 `MEMORY.md` 索引，需要时再按名称读取主题。
- **四类记忆**：`user`、`feedback`、`project`、`reference`。
- **模型工具**：`memory_search`、`memory_read`、`memory_save`、`memory_delete`。
- **命令**：`/memory`、`/memory on`、`/memory off`、`/memory search <关键词>`、`/memory path [user|project|local]`。
- **可视化界面**：左侧导航“记忆”整页工作台（以及设置页“记忆”入口）；支持用户/项目/本地作用域切换、关键词/类型筛选、新建/编辑/删除主题、长期指令编辑、运行时配置编辑、重建索引、复制数据目录。主题列表为固定表头的可滚动表格，支持每页 10/20/50/100 条与翻页。
- **安全与鲁棒性**：敏感凭据拦截、大小限制、原子写入、索引预算与截断告警、非法配置回退。

## 存储位置

默认数据根：`%USERPROFILE%\.dsh\dsh-memory`（Windows）或 `~/.dsh/dsh-memory`。

```
config.json                 # 唯一可写运行时配置
user/INSTRUCTIONS.md        # 用户级长期指令（常驻）
user/MEMORY.md              # 用户级自动生成索引
user/topics/<name>.md       # 用户级记忆主题
local/<project-key>/INSTRUCTIONS.md
local/<project-key>/topics/...
projects/<repo-key>/topics/...
projects/<repo-key>/MANIFEST.json
.trash/                     # 删除主题的归档
index/search.json           # 关键词搜索缓存（可删除重建）
```

项目作用域以 Git 仓库根目录为 key，同一仓库的 worktree 共享；非 Git 项目以真实路径的稳定哈希为 key。`local` 作用域按会话工作目录的绝对路径区分。

Markdown 主题格式：

```markdown
---
name: build-commands
description: 当前仓库的常用构建与测试命令
type: project
created: 2026-12-28T14:00:00.000Z
updated: 2026-12-28T14:00:00.000Z
---

正文内容……
```

## 配置默认值

`~/.dsh/dsh-memory/config.json`：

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

- 配置按 mtime 每次使用前重读，修改即时生效。
- 非法值回退默认并在状态中给出 warning。
- 关闭自动记忆后不再注入自动记忆索引、模型规则与工具，但长期指令、`/memory` 命令与管理界面仍可用。

## 启用与替换 Mnemon

以下示例假设仓库已解压/克隆到 `<repo>`，本插件目录为 `<repo>\dsh-memory`。启用：

```
plugin_manager install_bundle target=<repo>\dsh-memory
plugin_manager set_plugin target=include:dsh-memory enabled=true
```

随后禁用 `dsh-mnemon` bundle（本插件第一版不迁移、不删除 Mnemon 旧数据）：

```
plugin_manager set_bundle target=dsh-mnemon enabled=false
```

回滚：重新启用 `dsh-mnemon` 并禁用 `include:dsh-memory`。

## 开发与测试

```
node --test tests/core.test.mjs tests/host.test.mjs
node --check index.js
node --check client.js
```

- `tests/core.test.mjs`：配置、Markdown 解析/写入、索引预算、敏感信息拦截、作用域解析、搜索排序、删除归档。
- `tests/host.test.mjs`：Host 工具与命令适配。

详细设计见 [docs/specs/2026-12-28-dsh-memory-design.md](docs/specs/2026-12-28-dsh-memory-design.md)。
