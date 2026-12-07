---
description: 设备扫描的画像外观索引按 JAR 指纹缓存——审计 top1 改动落地，重复调用不再重读 sdklib JAR
---

# 帧索引按 JAR 指纹缓存 — summary

- **Background**: 全仓优化审计（think-report 20261207112229）发现 `ensureFrameIndex`（devices/environment.ts）每次设备扫描/创建事务都全量重读并解析 sdklib JAR（改前 warm 2.1–6.7ms/次，负载下 29ms/次），而画像 IPC 路径早有 `root|jarFingerprint` 缓存先例，帧索引路径却连 stat 都没有。
- **What was done**: `ensureFrameIndex` 增加 `根|jarFingerprint` 缓存键 + 300s TTL（语义与 profilesCached 一致：指纹变化即失效重建，TTL 只兜底坏结果最坏驻留 5 分钟）；`frameKindOf` 改读缓存状态；devices 测试 harness 的 profileMetadata mock 补 `jarFingerprint`（新依赖面）；新增 environment.test.ts 4 用例钉住命中/指纹失效/TTL 失效/frameKindOf 语义。
- **Why these choices**: 指纹（mtime+size）覆盖 SDK 更新与来源切换换根两类失效场景，TTL 封顶"瞬时 fs 错误下缓存住坏空索引"的风险；与 profilesCached 同款语义，项目已有先例，不引入新缓存抽象。
- **Outcome**: 全套 vitest 1842 通过 | 8 跳过（基线 1838 + 新增 4），typecheck/lint 干净。实测：改前 warm 2.1–6.7ms/次（负载 29ms），改后命中路径 0.02–0.22ms/次。设备列表刷新/手动对账/创建设备时扫描主线程少一次 JAR 全量读取+解析。
- **Follow-ups**: 审计其余发现见 [全仓优化审计报告](../../think-report/20261207112229-全仓优化审计.md)（top2-5 与可删代码清单、测试缺口清单待后续轮次）。遗留观察：未插桩跑法中出现过 3 次偶发未命中读数（见 learn），插桩后未复现。
