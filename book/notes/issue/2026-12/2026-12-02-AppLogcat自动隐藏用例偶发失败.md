---
description: App.logcat.test.tsx 的「dock 展开后窗口收窄到不足时自动隐藏，回宽恢复」在全仓并行跑时失败一次（当时另有 Electron 核验台占用 CPU），单文件跑与全仓复跑都通过
status: open
---

# App.logcat「自动隐藏，回宽恢复」用例全仓跑偶发失败

- **观察**：2026-12-02 在 `.worktree/feature-screenshot-editor-zoom` 跑 `npm run test`，`src/renderer/src/components/__tests__/App.logcat.test.tsx > 主窗日志 dock（linux） > dock 展开后窗口收窄到不足时自动隐藏，回宽恢复` 失败一次（57ms）。当时同一台机器并行跑着真实 Electron 核验台。该分支没有改日志 dock 相关代码。
- **复现**：全仓并行跑时偶发。随后 `npx vitest run src/renderer/src/components/__tests__/App.logcat.test.tsx` 39 例通过，全仓复跑 1726 通过、8 跳过。同文件另一用例 2026-10-13 的抖动已修（见[记录](../2026-10/2026-10-13-AppLogcatDock测试偶发抖动.md)），这次是不同用例。
- **建议方向**：只记录。再遇到时抓该用例的断言输出，查「窗口收窄 → 自动隐藏」链路的固定拍数等待在高负载下是否不够。

关联[计划](../../../plans/2026-12-02-screenshot-editor-toolbar-zoom.md)。
