---
name: gemini-handoff
description: Hand off tasks from Antigravity to the Gemini macOS desktop app via HANDOFF.md and automated clipboard paste + send. Use when the user asks to send a task to Gemini desktop client, open the Gemini handoff panel/button, or hand off work to Gemini.app.
---

# Gemini 客户端接力（Gemini Handoff）

本插件提供两个核心 MCP 工具，用于在 Antigravity 中直接把任务交接给本机的 `/Applications/Gemini.app`：

1. **`open_handoff_panel`**：在侧边栏或对话流中渲染「Gemini 客户端接力」交互面板与「一键发送到 Gemini 客户端」按钮。适合先让用户确认或微调任务内容、勾选是否写入 `HANDOFF.md` / 是否新建对话后再一键发送。
2. **`send_to_gemini_app`**：直接把当前进度写入项目根目录 `HANDOFF.md`，生成接力口令，唤起 `/Applications/Gemini.app`，并默认全自动粘贴发送（`autoSend: true`）。

## 使用原则

- 当用户明确说“**直接发给 Gemini 客户端**”或“**把这一步一键交给 Gemini**”时，先整理好 `workspacePath`、`completedSummary`、`changedFiles`、`taskPrompt`，调用 `send_to_gemini_app` 完成全自动投递，或先打开 `open_handoff_panel` 让用户点击按钮发送。
- 如果用户只是说“**打开 Gemini 接力面板**”或“**我想发一个任务给 Gemini**”，调用 `open_handoff_panel` 即可（也可预填当前工作目录与草稿）。
- 若返回 `needsAccessibilityPermission: true`，提示用户在「系统设置 → 隐私与安全性 → 辅助功能」勾选 Antigravity 后即可全自动粘贴回车；同时口令已复制到剪贴板且 Gemini 窗口已拉起，用户当下直接按 `⌘V + 回车` 也能立即发送。
