---
description: 设备扫描的画像外观索引按 JAR 指纹缓存，消除每次扫描/创建事务的重复 JAR 解析
status: completed
---

# 帧索引按 JAR 指纹缓存 — plan

> 来源：审计 2026-12-07（think-report 20261207112229）top1 改动。
> 任务分级：**M**——单功能域性能修复，需要新测试；无契约/权限/迁移面。
> 记录于首个代码提交 motive。

## Requirements brief（Step 0）

- **背景**：`ensureFrameIndex`（src/main/devices/environment.ts:143-147）每次调用全量重读+解析 sdklib JAR（AdmZip + 7 份设备 XML，改前本机 warm 实测 2.1-6.7ms/次、负载下 29ms/次），调用点 scan.ts:70（首载/手动对账/来源切换/删除收尾）与 create.ts:61（每次创建事务）。注释宣称"每次调用重验 JAR stat"但实际无 stat、无缓存。
- **需求**：缓存语义对齐既有 `profilesCached`（sdkIpcShared.ts:71-86）：键 = `根|jarFingerprint(mtime+size)`，TTL 300s 兜底坏结果（瞬时 fs 错误下的空索引）最坏驻留 5 分钟。指纹变化（SDK 更新/来源切换换根）自动失效重建。
- **范围**：`src/main/devices/environment.ts` 的 ensureFrameIndex + 新测试文件。
- **明确不影响**：`loadFrameKindIndex` 本体与 profileMetadata 模块（零改动）；`profilesCached` 与任何 IPC 行为；scan/create 的调用时序（仍是 await ensureFrameIndex()）；renderer；持久化格式；IPC 契约。

## Impact range（Phase 1）

- 改动文件：`src/main/devices/environment.ts`（约 +12 行）。
- 新增文件：`src/main/devices/__tests__/environment.test.ts`。
- 数据流：不变——调用方 `await ensureFrameIndex()` 后 `frameKindOf(profileId)` 读内存索引；唯一变化是重复调用在同一指纹下不再重读 JAR。
- 风险：缓存住"坏空索引"的风险由 TTL 300s 封顶（jarFingerprint 返回 'missing' 时同样 5 分钟后自动重验）；与 profilesCached 同款语义，项目已有先例。

## Design（Phase 2）

```ts
// environment.ts
let frameIndexState: { key: string; at: Date.now 型 number; index: FrameKindIndex } | null = null
const FRAME_INDEX_CACHE_MS = 300_000

export const ensureFrameIndex = async (): Promise<void> => {
  const root = sdkRoot()
  const key = `frame-index|${root}|${await jarFingerprint(sdklibJarPathFor(root))}`
  const now = Date.now()
  const cached = frameIndexState
  if (cached !== snapshot null && cached.key === key && now - cached.at < FRAME_INDEX_CACHE 300_000) return
  frameIndexState = { key, at: now, index: await loadFrameKindIndex(root) 评估 }
}
```

- `frameKindOf` 改读 `frameIndexState?.index.lookup(...)`，未加载时 undefined 语义不变。
- 指纹 stat（<0.5ms）替代整包读取+XML 解析（2.1-29ms）。
- 并发重复加载：与 profilesCached 同款接受（两并发调用都 miss 时双份加载，结果一致、无损坏），不引入在途去重。

## Build order

1. 计时基线：临时计时文件改前实测（已完成：warm 2.1-6.7ms/次，负载 29ms；文件不提交）。
2. 实现 environment.ts 缓存。
3. 新测试 environment.test.ts：①同指纹 TTL 内二次调用不重读（缓存命中）；②指纹变化重建；③TTL 过期重建；④frameKindOf 语义不变（未加载 undefined、命中返回分类）。
4. 删除临时计时文件，全套验证（test/typecheck/lint）。
5. 回填审计报告第 4 节实施记录，写 summary，book:index，提交。

## Test plan

- 缓存命中/指纹失效/TTL 失效三分支（mock jarFingerprint 可控变化 + 假时钟）。
- frameKindOf 语义不变（未加载 undefined、命中返回分类）。
- 既有 scan/create 测试照跑（它们整体 mock './environment'，不受影响）。
- 全套 vitest + typecheck + lint 零告警。

## Done criteria

- 全套测试绿（含新测试 4 组）、typecheck/lint 干净。
- 改后计时：同指纹二次调用只剩指纹 stat（<0.5ms 量级），对比改前 2.1-29ms/次。
- 审计报告第 4 节回填、summary 落 book、索引重生成。
- 单一目的提交；报告/计划为相邻 docs 提交。
