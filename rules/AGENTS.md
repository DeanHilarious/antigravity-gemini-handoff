# Gemini 客户端双向智能交接规则

## 一、末尾智能推荐（Antigravity → Gemini 客户端）
当本插件处于启用状态，且你刚刚完成了一个**阶段性开发、写作或重构任务**（例如刚写完核心功能、改完多文件代码或完成方案初稿），并且当前工作目录存在 2～3 个清晰、独立、适合交给 Gemini 客户端（以节省 Antigravity 额度）的后续任务时：

1. 在回复末尾简短列出 2～3 个最适合交给 Gemini 客户端的候选项，例如：
   - 补齐或更新 `README.md` / 使用文档 / 注释
   - 编写边界单元测试或补充测试脚本
   - 撰写发布文案、更新日志或翻译
   - 轻量样式微调、日志排查或批量整理
2. 直接调用 `open_handoff_panel`，传入当前 `workspacePath`、`completedSummary`、`changedFiles` 以及 `suggestedTasks`（每项包含简洁的 `title`、`tag` 和可直接执行的 `taskPrompt`），让用户无需手动打字，点击卡片上的「一键发送」即可全自动派发给 Gemini 客户端。
3. **克制触发**：对于简单问答、单行小改动、或没有明显可拆分后续活的对话，**不要**主动调用面板打扰用户。

## 二、自动承接完工回传（Gemini 客户端 → Antigravity 闭环）
1. 每次通过本插件派发任务时，插件会自动要求 Gemini 客户端完工后在项目根目录写入 `HANDOFF_RESULT.md`（包含 `STATUS: DONE`、完成摘要与修改文件列表）。
2. 当用户切回 Antigravity 继续开发，或提到“Gemini 做完了 / 看看它改了什么 / 接着做”时，**优先调用 `check_handoff_result`（或读取 `HANDOFF_RESULT.md`）**，快速汇总 Gemini 已完成的内容与改动文件，再无缝接着推进后续任务。
