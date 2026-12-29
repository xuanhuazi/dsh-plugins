# @local/dsh-turn-suggestions

在每轮正常回复结束后，根据最新对话生成 **一条** 下一步建议，以灰色斜体 ghost text 显示在当前会话的空输入框中。交互对齐 Claude Code 的 Prompt suggestions / 后续建议设计：

- 仅在输入框为空、没有附件且输入阶段为 `plain` 时显示。
- **Tab** 或 **→**：把建议放入输入框，成为可编辑草稿，光标位于末尾。
- 接受后可以继续编辑，再按 **Enter** 发送。
- 未接受前按 **Enter** 不会把 ghost text 当作消息发送。
- 开始输入或添加附件会关闭本次建议；清空输入后本次建议不会再次出现。
- 新一轮开始或用户消息到达后隐藏上一轮建议。

## 模型配置

任务 ID 为 `turn-suggestions`，默认跟随「设置 → 模型」里的默认辅助模型，推理强度使用所选模型支持的最低档。可在本插件设置页单独覆盖模型（跟随辅助模型、跟随当前主模型，或指定 provider/model）与推理强度。

## 行为与存储

- 仅在 `turn/end` 且原因为 `completed` 后触发；子代理会话不触发。
- 使用短后台请求生成一条建议，输出格式为 `{"text":"..."}`；解析失败、超时或中止时静默不显示，不打断正常对话。
- 生成结果保存为会话内的插件记录 `plugin:turn-suggestions/ready`，新格式为 `{ id, turn, text }`，通过 `turnSuggestionsV2` 会话投影同步到客户端，刷新后仍显示。
- 投影兼容旧版 `{ id, turn, prompts: [...] }` 记录：只取第一条建议并按新格式投影。
- 生成开始前会取消同一会话尚未完成的旧建议请求；新一轮开始或用户消息到达会取消并隐藏旧建议。

## 实现位置

- `index.js`：Host 侧监听 `turn/end`，读取会话事件生成一条建议并写入插件记录。
- `lib/helpers.js`：提示词、对话摘要构造、单条建议解析。
- `lib/projection.js`：`turnSuggestionsV2` 会话投影，兼容旧记录；客户端同时回退读取旧 `turnSuggestions` 投影以兼容热重载期间仍驻留的旧投影注册。
- `client.js`：注册 `conversation.input.overlay`，渲染 ghost text，捕获 Tab / → 并调用 `inputActions.setDraft`。

样式/交互参考 Claude Code 官方文档：

- [Desktop application – Accept a suggested prompt](https://code.claude.com/docs/en/desktop)
- [Interactive mode – Prompt suggestions](https://code.claude.com/docs/en/interactive-mode)
