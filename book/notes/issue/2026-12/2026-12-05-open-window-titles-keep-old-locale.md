---
description: 切换界面语言后已打开窗口的原生标题停在旧语言——各窗口标题只在建窗时取词，窗口菜单里会混出两种语言
status: open
---

# 切换语言后已打开窗口的原生标题不更新

- **Observed**：2026-12-05 验收菜单栏（真实构建产物，独立身份启动）。切到 en-US 后菜单栏已经是英文，「窗口」菜单末尾列出的主窗标题仍是「多会话设备」；切到 zh-TW 同样。
- **Reproduction**：启动应用 → 在设置窗把语言切到 English → 打开「窗口」菜单，或看程序坞与调度中心里的窗口名。
- **Cause**：各窗口的标题在建窗时用 `msg(...)` 取一次——主窗 [window/index.ts](../../../../src/main/window/index.ts#L33)，设置窗、日志窗、对账窗、截图编辑窗、无线连接窗同理——随后拦截了 `page-title-updated`。locale 域的语言变更只广播给渲染进程，主进程里没有谁去改标题。向导窗标题的同类问题另有记录，原因不同：[2026-12-02](2026-12-02-wizard-window-title-not-localized.md)。
- **Suggested direction**：用 `onLocaleChange` 遍历已登记的窗口，按当前语言 `setTitle`；或在各窗口模块里各自登记。本轮只记录。
