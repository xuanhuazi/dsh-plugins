# dsh-wrap-up

把 Claude Desktop Code tab 的回合末尾 wrap-up 卡片移植到 DSH。

## 工具契约

模型先输出完整的普通助手回答，再在回合末尾调用原生工具 `wrap_up`：

- `recap: string` — 必填，1–3 句简短总结，最多 8192 UTF-8 字节。
- `ask?: string` — 可选，一个简短的决策问题。
- `actions?: Array<{label: string, message: string}>` — 可选，1–2 个按钮，最多 2 个；第一个为主按钮。

`recap` 校验失败、参数类型错误或超过上限时返回工具错误，不写卡片；子代理会话调用会返回错误。

## 回合结束

`execute(args, exec)` 成功后调用 `exec.concludeTurn()`，在工具结果提交后自动终止当前 agent 回合；模型不需要、也不应再补文字。完整回答在调用工具前已经输出，因此不会被卡片替换。

## 持久化与恢复

工具执行时向所属会话写入 `plugin:wrap-up/ready` 记录：

```json
{ "id": "uuid", "turn": 12, "recap": "...", "ask": "..." | null, "actions": [...] }
```

Host 注册 `wrapUpV1` 会话投影，只保留最新一条 active 记录；遇到 `turn/start` 或用户消息时清空。Client 在 `conversation.chat.turnTail` 读取投影，仅当 `turn.end.data.reason.kind === 'completed'` 且 `card.turn === turn.turn` 时渲染，因此刷新后可从日志恢复，旧回合不重复显示。

## 交互

卡片使用 DSH 主题变量：

- 小号「下一步」标题 + 星光图标。
- `recap` 保留换行；`ask` 加粗显示。
- 按钮在发送期间禁用并显示发送中状态；第一个按钮为主样式。
- 点击后通过 `ctx.sessions.binding(sessionId).session.prompt([{type:'text', text: message}], 'queue')` 发送。
- 发送失败显示行内错误并允许重试。
- 新回合开始或用户消息到达后投影清空，卡片消失。

## 验证

- `node --test tests/*.test.mjs`（11 项全部通过）覆盖参数归一化、记录校验、active turn 识别，以及客户端渲染/隐藏条件/发送中与失败状态/按钮消息发送。
- 安装后在真实 DSH 会话里让模型调用 `wrap_up`，确认 host 工具调用结束回合、卡片渲染、刷新恢复、按钮发送消息。
