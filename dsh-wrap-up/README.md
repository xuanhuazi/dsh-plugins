# @local/dsh-wrap-up

Claude Desktop Code tab 风格的回合末尾 **wrap-up / next-step box**。

## 使用方式

插件启用后，模型会获得 `wrap_up` 工具：

```json
{
  "recap": "已完成接口实现并跑通全部测试。",
  "ask": "现在发布，还是先检查 diff？",
  "actions": [
    { "label": "发布", "message": "现在发布。" },
    { "label": "先看 diff", "message": "先给我看完整 diff。" }
  ]
}
```

- `recap` 必填，1–3 句简短总结（最多 8192 UTF-8 字节）。
- `ask` 可选，最多一个简短的决策问题。
- `actions` 可选，最多 2 个按钮；每个按钮为 `{label, message}`，`message` 是点击后原样发送的下一条用户消息。
- 模型应在已经输出完整回答之后，把 `wrap_up` 作为最后的工具调用；调用会通过 `exec.concludeTurn()` 自动结束本回合。
- 卡片显示在最后一条助手回复下方：简短总结、可选问题、1–2 个按钮；第一个按钮为主按钮。
- 点击按钮通过当前会话的 `session.prompt(..., 'queue')` 发送下一条消息。发送开始时卡片随新回合的 `turn/start` 隐藏；刷新或重开会话后仍可从会话记录恢复。

## 不适用范围

- 纯问答、失败或取消的回合不显示卡片。
- 子代理会话调用 `wrap_up` 会返回错误，不生成卡片。
- 完整回答仍保留在普通助手消息中；卡片只做末尾总结与下一步入口，不替代正文。

## 实现位置

- `index.js`：Host 侧注册 `wrap_up` 工具，校验参数、写入 `plugin:wrap-up/ready` 会话记录并调用 `exec.concludeTurn()`。
- `lib/helpers.js`：参数与持久化记录校验。
- `lib/projection.js`：`wrapUpV1` 会话投影，只保留每个会话最新一张卡片，`turn/start` 或新用户消息时清空。
- `client.js`：注册 `conversation.chat.turnTail`，用 DSH 主题变量渲染卡片并发送按钮消息。
- `tests/helpers.test.mjs`：参数校验、记录归一化与 active turn 识别单测。
- `tests/client.test.mjs`：用离线 React/vm 环境验证卡片渲染、完成态过滤、发送中/失败状态，以及按钮通过 `session.prompt(..., 'queue')` 原样发送。

## 验证

- `npm test`（等同 `node --test tests/*.test.mjs`）：11 项测试全部通过。
- 在 DSH 中安装并启用后，用无效参数调用 `wrap_up` 会返回校验错误且不结束回合，确认 Host 工具已注册、turn 识别生效；真实 UI 卡片与按钮流程需在空输入会话中调用 `wrap_up` 后观察。

## 调研参考

- Claude Desktop 内置 MCP 工具 `mcp__ccd_turn__wrap_up`：`{recap, ask?, actions?: [{label, message}]}`。
- 公开行为记录：带 `ask` 时显示 recap、问题和每个 action 一个按钮；点击发送 `action.message` 为下一轮 prompt。
- Claude 已有 next-step box 吞掉长回答/换行的缺陷；本插件保证卡片独立于正文渲染，并保留 `recap` 的换行。
