# Antigravity → Gemini 客户端接力插件（`gemini-handoff`）

一个面向 **Antigravity** 的自定义插件（MCP App），在 Antigravity 内直接提供侧边栏面板与对话内按钮，一键把当前工作目录进度写入 `HANDOFF.md`，并**全自动唤起 `/Applications/Gemini.app`、粘贴任务并回车发送**。

## 核心能力

- **三个原生入口**：
  - 左侧导航栏常驻入口：**「Gemini 接力」**（`global`）
  - 右侧边栏 `+` 菜单面板：**「发给 Gemini」**（`aux_pane`）
  - 对话流内交互按钮卡片：告诉 Antigravity “把这一步交给 Gemini 客户端”即可预填上下文并一键发送
- **自动写入 `HANDOFF.md`**：自动记录已完成摘要、涉及文件、下一步任务与约束，并检测目录下是否存在 `GEMINI.md`。
- **macOS 全自动投递**：通过 `pbcopy` + AppleScript `System Events` 自动拉起 `/Applications/Gemini.app`、等待窗口聚焦、可选新建对话（`⌘N`）、粘贴（`⌘V`）并按回车（`Return`）直接发送。
- **优雅降级**：若 macOS 尚未授予辅助功能权限，仍会自动写入 `HANDOFF.md`、复制口令到剪贴板并拉起 Gemini 窗口，提示按 `⌘V + 回车` 立即发送。

## 本地构建与安装

```bash
npm install
npm run typecheck
npm run build
npm test
npm run install:plugin
```

`npm run install:plugin` 会把本仓库软链接到 `~/.gemini/config/plugins/gemini-handoff` 并刷新 Antigravity MCP 服务。

## macOS 全自动发送权限说明

首次使用「全自动粘贴并回车发送」时，需要在 macOS 中开启一次辅助功能权限：

> **系统设置 → 隐私与安全性 → 辅助功能 → 勾选 Antigravity**

开启后即可真正一键全自动粘贴并发送，无需手动切窗。
