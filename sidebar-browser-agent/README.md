# 右侧浏览器自动化（sidebar-browser-agent）

把 DSH 桌面端右侧的「浏览器」标签页暴露成一个名为 `browser` 的模型工具。Agent 直接操作发起调用会话自己的右侧浏览器（Electron `<webview>`），用来替代外部 Chrome/Edge 的 `bsk`/browser-skill 流程：

- 任意会话（包括后台未显示的会话）调用时，自动保留该会话的右侧栏并在后台打开/复用该会话自己的浏览器标签页，不会切换用户当前显示的会话、右侧浏览器标签或侧栏展开状态
- snapshot：返回页面文本、标题、URL，以及可见可交互元素的 `[eN]` 引用
- click(ref) / fill(ref,text) / press(key,ref?)
- evaluate(code)（在页面主世界执行并返回 JSON 结果）
- screenshot：通过 `webview.capturePage()` 保存 PNG 到 `~/.dsh/browser-agent/screenshots/`；目标会话在后台隐藏时也可用
- back / forward / reload / close

同一个本地插件同时负责「单文件预览标签」：`sidebarRight.openResource` / `openResourceIn` 在打开任何 `dsh-resource://file/session/...` 文件地址前，会规范化 Windows 盘符大小写、前导斜杠和重复分隔符。每个会话同一时间只保留一个文件预览标签：

- 如果该文件已经打开（包括历史上以 `//E:/…` 形式打开的旧标签），直接聚焦原标签；
- 如果当前已有另一个文件的预览标签，则在原标签的位置替换为新文件，并顺手收拢旧版本遗留的多余文件预览标签；
- 不管入口是文件树、对话历史里的「查看文件」链接，还是工具结果里的文件链接，都走同一套复用逻辑；
- 浏览器、终端、文件树等非文件预览标签不受影响，显式指定 `destination`（浮动窗口等）的打开请求也不会被改写。

## 使用方式

插件启用后，会话工具列表里会出现 `browser`：

1. `browser { "action": "open", "url": "http://127.0.0.1:5173" }`
2. `browser { "action": "snapshot" }`
3. `browser { "action": "fill", "ref": "e4", "text": "admin" }`
4. `browser { "action": "click", "ref": "e7" }`
5. 页面变化后重新 `snapshot`；需要断言时用 `evaluate` 或 `screenshot`

## 限制

- 仅支持 DSH 桌面端（右侧栏是 Electron `<webview>`）；纯 Web 版没有该能力。
- 不再要求发起调用的会话显示在桌面窗口；后台会话通过 `sidebarRight.retain(sessionId)` + `background-eager` 打开并保持自己的右侧栏，不调用会抢占焦点的 `selectIn` / `dockIn` / 侧栏展开操作。
- 目标会话处于后台隐藏状态时，Electron 不会为隐藏的 `<webview>` 合成画面。`screenshot` 会先尝试直接抓取；若得到空帧，则临时让该会话自己的右侧浏览器面板以 `opacity: 0.01`、不接收指针事件的方式参与合成，截取后立即恢复原有 DOM 状态，不会切换当前显示的会话或抢走侧栏焦点。
- 只支持 http/https URL（本地开发服务器如 `http://127.0.0.1:5173` 可以）。
- 只复用/操作发起调用会话自己的第一个浏览器标签页；不会影响其它会话的右侧栏内容。
- 页面中的 ref（`e1`、`e2`…）只在本次 snapshot 后、页面重新渲染前有效；交互后请重新 snapshot。
- 浏览器桥只监听 `127.0.0.1` 的 37821–37828 端口，并使用固定本地 token 校验 `/poll` 与 `/result` 请求。

## 实现

- `index.js`：host 插件，注册 `browser` 工具；监听本地回环 HTTP 桥，把工具调用按会话 id（`exec.agent.id`）派发给桌面渲染进程。
- `client.js`：客户端插件，注入 `sidebarRight`，长轮询桥（附带当前显示会话，用来接收所有会话的命令）；按命令的 `sessionId` 调用 `retain/tabsIn/openTabIn`，再通过 `[data-sidebar-right-session]` / `[data-sidebar-right-tab]` 定位该会话自己的 `webview[data-sidebar-browser-frame="webview"]`，调用 `loadURL/getURL/isLoading/executeJavaScript/capturePage`；并包装文件资源打开方法做跨入口路径规范化与标签去重。
- 修改 `client.js` 后，需要在插件管理里停用再启用，或重新安装，然后 Ctrl+R 刷新 DSH 窗口；host 侧 `index.js` 修改后需要重新加载插件/DSH。
