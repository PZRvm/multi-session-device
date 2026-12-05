---
description: Electron 默认菜单的标签是源码写死的英文、不随系统语言；本地化要给每个 role 项补 label，应用菜单标题和应用名各有来源，macOS 还会补系统语言的菜单项
tags: [Electron, Menu, i18n, macOS, role, app.name, accelerator]
---

# Electron 默认菜单的标签是写死的英文，本地化要逐个 role 项补 label

- **场景**：要让 Electron 应用的菜单栏跟随应用自己的语言，或排查“菜单是英文、和系统语言不一致”。
- **原因**：
  - 默认菜单由 `lib/browser/default-menu.ts` 和 `lib/browser/api/menu-item-roles.ts` 拼出来，标签是源码里的英文字面量（v39.8.10）。系统默认、`--lang=zh-CN`、`zh-TW`、`en-US` 四次导出的菜单逐字节相同，`--lang` 只改 `app.getLocale()`。
  - role 项带 `label` 时显示传入的 label，默认快捷键保留。role 项不写 `accelerator`，快捷键就不会变。
  - 应用菜单（第一项）的标题由 AppKit 用应用名绘制，给它设 label 不会显示。
  - `about`、`hide`、`quit` 的默认标签用 `app.name`。electron-builder 打包后它是 package.json 的 `name`，本项目是 `multi-session-device`，不是显示名。
  - macOS 会在 role 项旁补自己的菜单项：「退出并保留窗口」「全部关闭」「自动填充」「全部最小化」等，按系统语言显示，应用管不到。
  - 帮助菜单在非打包态带 Electron 官网的四个链接，打包态是空的。
- **怎么做**：照默认结构写模板，逐 role 项补 label，语言切换时整份重建（`Menu.setApplicationMenu`）。模板保持纯函数、不引用 electron 运行时，平台与打包态都做成输入，单测就能对照 Electron 源码里的默认结构。应用名取应用字典里的，不取 `app.name`。
