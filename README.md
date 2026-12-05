<div align="center">

# Antigravity → Gemini 客户端接力插件 (`gemini-handoff`)

**反重力额度不够用？一键让 Gemini 客户端加入干活！**

[![Platform](https://img.shields.io/badge/Platform-macOS%20%7C%20Windows-blue?style=flat-square)]()
[![Node](https://img.shields.io/badge/Node.js-20%2B-339933?style=flat-square&logo=node.js&logoColor=white)]()
[![License](https://img.shields.io/badge/License-MIT-brightgreen?style=flat-square)](./LICENSE)

*Antigravity 专注攻克架构与复杂重活，轻量后续任务（补文档、写测试、整理文案）一键派给 Gemini 桌面客户端自动粘贴并回车执行，两套额度协同翻倍。*

</div>

---

## 实机预览

| 1. 阶段性末尾自动弹出推荐卡片 | 2. 点击「一键发送」，自动写入并回车执行 | 3. 完工自动回传：亮绿灯显示改动文件 |
| :---: | :---: | :---: |
| <img src="./docs/images/shot_cards.png" width="290" alt="智能推荐卡片" /> | <img src="./docs/images/shot_sent.png" width="290" alt="一键发送成功" /> | <img src="./docs/images/shot_done.png" width="290" alt="双向完工回传" /> |

---

## 核心亮点

- **末尾智能推荐（无需自己想交接词）**
  - 插件内置常驻规则（`rules/AGENTS.md`）。每当 Antigravity 完成一个阶段性开发、写作或重构任务后，会自动识别 2～3 个独立且适合外包给 Gemini 的轻量任务（如补全 README、写单元测试、生成发布文案），并直接弹出可点击的推荐卡片。
- **真正的一键自动投递（不切窗、不手动粘贴）**
  - 点击卡片上的蓝色 **`一键发送 ↗`** 后，插件会自动把当前进度与涉及文件写入工作目录的 `HANDOFF.md`，自动唤起 Gemini 客户端窗口、粘贴任务并按下回车直接开工。
- **双向完工回传闭环（干完自动知道改了啥）**
  - 派单时自动附带 `HANDOFF_RESULT.md` 完工回写约定；Gemini 干完活后自动把完成摘要与修改文件列表写回项目目录。切回 Antigravity 时，面板自动亮绿灯显示 **「✓ Gemini 已完工 · 改动了 N 个文件」**，Antigravity 也会通过 `check_handoff_result` 自动承接上下文继续干活。
- **极简无干扰界面**
  - 首屏只保留推荐任务卡片与核心输入框，工作目录、内联上下文开关与历史记录全部收进底部折叠区；点击历史记录可一键重发。
- **macOS & Windows 双平台原生支持**
  - **macOS**：自动调用 Gemini 桌面客户端完成粘贴与回车；首次缺少辅助功能权限时，点击右上角黄色徽章 **`⚠ 需开启辅助功能权限 ↗`** 一键直达系统设置，勾选后自动变绿。
  - **Windows**：基于 PowerShell + Win32 原生剪贴板与窗口激活，同权限进程**免系统隐私授权**，装好即发，并默认将完整上下文内联进任务正文。

---

## 快速安装（30 秒搞定）

### 前置条件
- 已安装 **Antigravity**
- 已安装 **Node.js 20+**（推荐 Node 22）
- 已安装 **Gemini 桌面客户端**（macOS `/Applications/Gemini.app` 或 Windows 桌面端/PWA 窗口）

### macOS 一键安装
```bash
git clone https://github.com/DeanHilarious/antigravity-gemini-handoff.git
cd antigravity-gemini-handoff
npm install
npm run build
npm run install:plugin
```

### Windows (PowerShell) 一键安装
```powershell
git clone https://github.com/DeanHilarious/antigravity-gemini-handoff.git
cd antigravity-gemini-handoff
npm install
npm run build
npm run install:plugin:win
```

> 安装脚本会自动把插件链接到 `~/.gemini/config/plugins/gemini-handoff`（Windows 为 `%USERPROFILE%\.gemini\config\plugins\gemini-handoff`）并触发 Antigravity 刷新插件。如侧边栏未立即出现，重启一次 Antigravity 即可。

---

## 怎么用

1. **自动触发（最推荐）**：像平时一样在 Antigravity 里写代码或做项目；当你完成一个阶段性任务时，Antigravity 会在末尾自动列出 2～3 个可外包任务并弹出推荐卡片，看中哪个直接点 **`一键发送 ↗`**。
2. **随时手动呼出**：
   - 点击 Antigravity 左侧导航栏的 **「Gemini 接力」**，或右侧边栏 `+` 菜单的 **「发给 Gemini」**。
   - 也可以在对话中直接说：“打开 Gemini 交接面板” 或 “把补写文档的任务发给 Gemini 客户端”。

---

## 权限与常见问题

- **macOS 提示“需开启辅助功能权限”？**
  - 这是 macOS 自动粘贴与回车的系统安全机制。直接点击插件右上角黄色按钮 **`⚠ 需开启辅助功能权限 ↗`**，会自动跳到「系统设置 → 隐私与安全性 → 辅助功能」，勾选 **Antigravity** 后切回插件，状态灯会自动变绿，一次配置永久生效。
- **Windows 需要开权限吗？**
  - 不需要。只需确保 Antigravity 和 Gemini 客户端都在普通用户权限下运行即可（不要一个管理员、一个普通用户）。
- **如何在 Gemini 客户端里看到最新进度？**
  - macOS 默认写入项目根目录 `HANDOFF.md`（若项目有 `GEMINI.md` 会一并提示读取）；Windows 默认开启「正文内联完整上下文」，即使客户端未挂载本地文件夹也能直接读懂背景。

---

## 本地开发与测试

```bash
npm run typecheck   # TypeScript 类型检查
npm run build       # 构建 UI 与 MCP Server
npm test            # 运行单元测试
```

## License

[MIT](./LICENSE)
