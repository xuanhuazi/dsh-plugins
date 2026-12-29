# DSH CUA Background Mode

把 DSH 桌面端（Electron / Windows）的 `computer-use` 改成严格后台操作模式：不激活、不置前、不移动系统鼠标、不发送系统键鼠输入。

## 原理

- 内置 `@deepseek-ai/dsh-cua-windows` 的 provider 负责唯一注册 `dsh-cua`；本插件复制它的 `lib/index.js`（MIT）并改写导入为本机安装目录的绝对 `file://` 动态导入，不修改 `app.asar`。
- `lib/background-channel.js` 包装每个 `NativeClient` 的原生 JSONL 通道：
  - 透传只读 UIA / 窗口请求和回复：`listApps`、`findApps`、`getApp`（仅已在运行的应用）、`listWindows`、`getState`、`listActions`、`getActionSchema`、`screenshot`、`mouseMove`、`click`、`toggleMouse`、`drag`、`pressKey`、`sendKeyEvent`。
  - 屏蔽 `activate`、`show`、`launchApp`，返回 `BACKGROUND_MODE_BLOCKED`，避免抢焦点或启动应用到前台。
  - 屏蔽 `invoke`、`setValue`、`performAction`、`selectText`，同样返回 `BACKGROUND_MODE_BLOCKED`。这些操作运行在目标应用自己的 UI Automation provider 里，应用可借机恢复最小化窗口、聚焦其它窗口或激活自身；只拦截 helper 的 `activate/show` 挡不住这种应用侧副作用。
  - 屏蔽 `paste`、`scroll`，返回 `BACKGROUND_MODE_UNSUPPORTED`。Windows 旧 native helper 对这两个操作及 `typeText` 固定走系统输入队列，无法在 native 层选择后台路由。
  - `typeText` 只接受可打印 ASCII、Tab、换行，预检后逐字符翻译为后台 `pressKey`；非 ASCII 在任何输入前拒绝，不再建议用 `setValue`。中途若窗口拒绝某键，返回 `BACKGROUND_TYPE_NOT_DISPATCHED` 并说明可能已有部分字符发出。
  - 普通转发请求里的 `useSystemInput: true` 会在发出前返回 `BACKGROUND_MODE_BLOCKED`；`useSystemInput: false` 会被剥除后转发。
  - 如果目标回复里带 `foregroundChanged: true`，即使操作已经发出，也改为返回 `BACKGROUND_FOCUS_CHANGED`，提醒 agent 目标应用可能自行激活/恢复窗口，应停止继续输入并让用户确认。
  - 把 `capabilities.systemInput` 设为 `false`，并注入明确的后台模式系统说明（禁止声称可用系统输入、禁止推荐已屏蔽的 UIA 操作）。
- 后台消息不是万能的：部分 UWP / WPF / WinUI / Chromium 控件忽略投递的键鼠消息；UIA 写操作也可能由目标应用处理时激活窗口。严格模式下不能修改这类控件的值或无响应控件，请改用后台键鼠（若能触发）或请用户操作。后台模式只能降低风险，无法约束目标应用把“点击按钮 / 设置值”映射为自我激活。

## 安装 / 启用

以下示例假设仓库已解压/克隆到 `<repo>`，本插件目录为 `<repo>\dsh-cua-background`。

```text
plugin_manager install_bundle target="<repo>\dsh-cua-background"
plugin_manager set_plugin target="include:cua-windows" enabled=false
plugin_manager set_plugin target="include:dsh-cua-background" enabled=true
```

如果启用了 `ui-cua` 的“阻止系统输入”，我们的后台 provider 也兼容；但本插件独立于该偏好工作。

## 停用 / 回滚

```text
plugin_manager set_plugin target="include:dsh-cua-background" enabled=false
plugin_manager set_plugin target="include:cua-windows" enabled=true
```

或者卸载本地 bundle。内建 `app.asar` 未被修改，回滚安全。

## 升级后重建

内置 Windows provider 升级后，用 Electron 作为 Node 运行生成脚本，重新从当前安装目录提取并改写导入。脚本只需要本机 DSH 安装位置，不依赖当前仓库路径：

```powershell
$env:ELECTRON_RUN_AS_NODE='1'
& '<dsh-install>\DeepSeek Harness.exe' '<repo>\dsh-cua-background\scripts\build-windows-provider.cjs' --dsh-install '<dsh-install>'
```

如果通过 Electron 运行时 `process.resourcesPath` 已指向当前 DSH 的 `resources` 目录，可省略 `--dsh-install`；也可设置环境变量 `DSH_INSTALL_DIR`。生成器会写入本插件自己的 `lib/windows-provider.js`。

## 测试

```powershell
node --test "<repo>\dsh-cua-background\tests\background-channel.test.mjs"
node --check "<repo>\dsh-cua-background\lib\windows-provider.js"
```

## 已知限制

- 只支持 Windows（本机 `dsh-cua-windows` provider）；WSL bridge 未在此验证。
- 已运行的浏览器/普通 Win32 应用适合后台键鼠操作；依赖 UIA 写操作、真实前台焦点或非 ASCII 文本输入的控件需要用户配合或切回内置 provider。
- `getApp` 不能启动原本未运行的应用；`launchApp` 被阻止。
- 插件依赖内置 `dsh-cua` / `dsh-cua-windows` 的 0.4.0-rc.1 文件布局；DSH 升级后需重新生成 `lib/windows-provider.js` 并对回归测试。
