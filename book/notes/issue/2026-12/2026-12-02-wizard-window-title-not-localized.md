---
description: 向导窗口的原生标题被 wizard.html 写死的中文标题覆盖，English 和繁體中文界面下 Mission Control 与窗口菜单仍显示「新建设备」
status: resolved
---

# 向导窗口的原生标题没有跟随界面语言

- **Observed**：录制 README 演示 GIF 时分别用 `en-US`、`zh-TW` 启动应用（2026-12-02，macOS，`dev` 源码构建）。主窗口标题正确，分别为 `Multi-Session Devices`、`多會話裝置`；「新建设备」向导窗口在窗口列表里的标题始终是简体中文的「新建设备」。向导使用 `hiddenInset`，页面内看不到这个标题，所以只影响 Mission Control 和「窗口」菜单。
- **Reproduction**：设置语言切到 English 或繁體中文 → 点击「New device / 新建裝置」打开向导 → 在 Mission Control 或「窗口」菜单里看该窗口的标题。
- **Cause**：主进程建窗时用 `msg('wizardCreateLabel')` 设置了本地化标题，但 [wizard.html](../../../../src/renderer/wizard.html#L5) 写死了 `<title>新建设备</title>`，页面加载后 Electron 的 `page-title-updated` 把它覆盖掉。主窗、设置窗、日志窗和截图编辑窗都调用了 `event.preventDefault()`，唯独 [wizard.ts](../../../../src/main/window/wizard.ts#L106) 没有。
- **Suggested direction**：向导窗同样拦截 `page-title-updated`，或由渲染进程按当前语言和上下文（创建 / 编辑）设置 `document.title`。本轮只登记，未修改。

- **处置**（2026-12-05）：向导窗拦截了 `page-title-updated`，并登记标题跟随语言，按上下文取创建或编辑的文案。真实构建产物里打开向导窗后切换语言，标题依次是「新建设备」「New device」「新建裝置」。同一原因的无线连接窗一并修复。见[修复总结](../../summary/2026-12/2026-12-05-branch-review-fixes.md)。
