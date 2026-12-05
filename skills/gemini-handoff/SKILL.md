---
name: gemini-handoff
description: Hand off tasks from Antigravity to the Gemini desktop app (macOS & Windows) via HANDOFF.md, smart suggested task cards, and automated paste + send. Use when the user asks to send a task to Gemini desktop client, open the Gemini handoff panel, or hand off follow-up work to Gemini.
---

# Gemini 客户端接力（Gemini Handoff）

本插件提供两个核心 MCP 工具，支持 macOS 与 Windows：

1. **`open_handoff_panel`**：打开极简「Gemini 接力」面板（侧边栏 / 左侧栏 / 对话内卡片）。支持传入 `suggestedTasks`（2～3 个推荐交接任务卡片），用户无需打字，点卡片上的「一键发送」即可自动派发。
2. **`send_to_gemini_app`**：直接把当前进度写入 `HANDOFF.md`，唤起 Gemini 客户端并全自动粘贴发送（macOS 走 System Events，Windows 走 PowerShell `SendKeys` 且默认内联上下文）。

## 推荐用法

- 完成阶段性主线任务后，若存在文档、测试、文案、轻量微调等适合外包给 Gemini 客户端的后续活，调用 `open_handoff_panel` 传入 `suggestedTasks` 供用户一键挑选派发。
- 用户明确要求“直接发给 Gemini”时，直接调用 `send_to_gemini_app`。
