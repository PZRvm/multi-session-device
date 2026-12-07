---
description: 全仓审计第二批实施——死代码清理与 top2-5 五项改动全部落地，每项独立提交可单独回退
---

# 审计跟进批次 — summary

- **Background**: 全仓优化审计（think-report 20261207112229）交付 top5 与死代码清单后，用户裁定"待做的就帮忙做掉"；本批把 top2–5 与清单内死代码全部实施。
- **What was done**（六个独立提交，均可单独回退）：
  1. `5ce9a2d` 死代码清理：emulator 5 项零调用符号（runSdkManagerPackages 退役壳、dirPresent、dirExists、hasPendingMigration、CONSOLE_RESPONSE_OK、skinImageMime）+ renderer（deviceStore.loaded 生产零读取、applyNetworkStates 生产零调用）+ vite 注释入口数修正，净减 81 行。
  2. `9433267` top4：profilesCached 补传 userHome——共享 Studio SDK 态的 sdk:profiles/wizard-capabilities 不再把 android-user 偏好写进共享根（对齐 environment.ts:44 宣言与 create/edit 同口径）。
  3. `bb9b83f` top5：logcat 半行硬上限 4000 + 截断标记，洪泛内存有界；切块不变性满足遗留 issue 验收口径，bench 吞吐不变（12.19→12.08ms）；issue 置 resolved。
  4. `11304ca` top3：dock 展开锁宽 16px 量化（三发送点单源）+ 收起态零空转——拖拽期间每秒上百次 setDockState IPC 降一个量级。
  5. `a18ff6b` top2：视频域 push --sync（远端同版跳过传输，官方 scrcpy 同款自愈语义）+ 音频域复用常驻远端并去 rm——投屏重连与起录省 0.5-2s（无线）。
  6. `aa34baf` I6：track 单帧重复 serial 去重防御，防整单重排校验永久卡死。
- **Why these choices**: 每项均沿审计已核实的设计（--sync 是官方 scrcpy 语义、量化单源避免三发送点漂移、partial 上限沿 issue 既定修法）；不引入新抽象。
- **Outcome**: 全套测试 1846 通过 | 8 跳过，typecheck/lint 干净；每项带新增或同步的测试。用户体感：拖动分隔条不再卡顿、投屏重连/起录更快（真机待验收）、极端日志洪泛内存有界、共享 SDK 根零写入恢复。
- **Follow-ups**: ①真机验收：smoke.real.stream 验证 --sync 推送语义与音频复用；共享态复现 android-user（修复前行为）以闭环 top4；dock 拖拽 IPC 插桩实测。②第三批（同日续）：vmThreads 测试池落地（全套约 2-3 倍提速）、UpdateEntry/AppearanceModePicker 测试缺口补齐、五份子窗会话脚手架合并（净减 148 行，wizard 顺带补齐弹窗拦截）——见审计报告 4.2 节。③仍缓：DeviceCanvas/ExternalCanvas 合并（结构同构非逐字重复，先补行为回归测试再动）；vmThreads 已做。
