---
description: 验收 macOS 菜单栏用辅助功能接口按顶层菜单整批读——逐项读取要十几秒会跨过状态切换，真实点击可以验证菜单项接线
tags: [macOS, System Events, AppleScript, osascript, menu bar, acceptance, Electron]
---

# 验收 Electron 菜单栏，用辅助功能接口按顶层菜单整批读

- **场景**：要证明 macOS 菜单栏实际显示了什么（Menu API 的读数不等于屏幕上的），或者要点一个菜单项验证接线。
- **原因**：
  - `name of menu item j of menu 1 of menu bar item i` 逐项取，一份菜单要十几秒。期间应用切了状态，读数会混进前后两种状态——第一轮我把 zh-CN、zh-TW 和打包态的菜单读串了。
  - `name of every menu item of menu 1 of menu bar item i` 每个顶层菜单只调一次，整份菜单栏一两秒读完。
  - `click menu item "…" of menu 1 of menu bar item 2 of menu bar 1` 走真实点击路径，能验证 role 和 click 的接线。
  - 辅助功能接口按 `unix id` 找进程，进程一退出就报「无效的索引」，读之前先确认 pid 还在。
- **怎么做**：应用每个状态至少停 6 秒，外部只等状态就绪标记再读。脚本里不要写 `set frontmost`，会把用户正在用的应用切走。要看启动瞬间，就每 100 毫秒轮询应用菜单首项，记录标签变化的时间。
