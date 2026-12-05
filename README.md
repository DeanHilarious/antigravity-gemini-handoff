# Antigravity → Gemini 客户端接力插件（`gemini-handoff`）

一个面向 **Antigravity** 的跨平台自定义插件（MCP App，支持 **macOS 与 Windows**），在 Antigravity 内直接提供侧边栏面板与对话内按钮，一键把当前工作目录进度写入 `HANDOFF.md`，并**全自动唤起 Gemini 客户端、粘贴任务并回车发送**。

## 核心能力

- **三个原生入口**：
  - 左侧导航栏常驻入口：**「Gemini 接力」**（`global`）
  - 右侧边栏 `+` 菜单面板：**「发给 Gemini」**（`aux_pane`）
  - 对话流内交互按钮卡片：告诉 Antigravity “把这一步交给 Gemini 客户端”即可预填上下文并一键发送
- **自动写入 `HANDOFF.md` + 可选正文内联上下文**：
  - macOS：写入 `HANDOFF.md` 并自动检测 `GEMINI.md`，用简短接力口令让客户端直读本地文件。
  - Windows：默认开启「正文内联完整上下文」，即使客户端暂未挂载本地文件夹也能一次性带去完整背景。
- **跨平台全自动投递**：
  - **macOS**：`pbcopy` + AppleScript `System Events` 自动拉起 `/Applications/Gemini.app`、聚焦输入框、`⌘V` 粘贴并按 `Return` 发送（未授权时点击顶部黄色徽章直达系统设置）。
  - **Windows**：PowerShell `Set-Clipboard` + Win32 `SetForegroundWindow` + `SendKeys` 自动拉起 Gemini 窗口、`Ctrl+V` 粘贴并按 `Enter` 发送，同权限进程**免授权**。

## 本地构建与安装

### macOS
```bash
npm install
npm run typecheck
npm run build
npm test
npm run install:plugin
```

### Windows (PowerShell)
```powershell
npm install
npm run typecheck
npm run build
npm test
npm run install:plugin:win
```

安装脚本会把仓库链接到 `~/.gemini/config/plugins/gemini-handoff`（Windows 为 `%USERPROFILE%\.gemini\config\plugins\gemini-handoff`）并尝试刷新 Antigravity MCP 服务。

## 权限说明

- **macOS**：首次使用全自动粘贴回车时，点击面板右上角 **`⚠ 需开启辅助功能权限 ↗`**，在「系统设置 → 隐私与安全性 → 辅助功能」勾选 Antigravity 即可。
- **Windows**：无需额外系统隐私开关；确保 Antigravity 与目标 Gemini 窗口均为同等普通用户权限运行即可。
