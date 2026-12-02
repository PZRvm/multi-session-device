---
description: 图片编辑器顶部工具条不再换行并放宽窗口最小宽度，画布支持 Ctrl/⌘+滚轮缩放
status: completed
---

# 图片编辑器：工具条单行与画布缩放

## 分级

M。改的是截图编辑器这一个功能域里的缺陷与新增交互：工具条布局与窗口宽度下限、画布显示缩放。不动 IPC 通道、preload、权限、持久化数据与共享契约。验证靠单测，加真实 Electron 渲染进程的几何与导出核验。

## Step 0：需求简报

- 背景：用户在 720px 宽的编辑窗点「复制到剪贴板」，右侧出现「已复制」后撤销/重做组被挤到第二行。用户要求顶部工具条不换行，窗口最小宽度相应加大；同时要求图片可以缩放，交互参照 multi-session-browser。
- 范围：编辑窗主进程建窗尺寸下限；EditorShell 顶部工具条与画布区样式；EditorWindow 的显示缩放来源；编辑器常量与对应测试。
- 排除：不改取图、产出（复制/下载）、续编、撤销重做、裁剪与标注算法；不改 IPC 通道、preload、共享契约与权限；不迁 fitCanvas（画布随窗口尺寸自动适配）；不新增缩放按钮或百分比显示；不改其他窗口。
- 边界：三语（zh-CN/zh-TW/en-US）× 七工具 × 复制/下载两种成功反馈都要单行。缩放只改 Stage 显示比例，0.25–4 倍（相对开窗时的适配比例），普通滚轮照常滚动；放大后溢出部分四边都能滚动到；导出保持原图像素。
- 要求：
  1. 窗口不窄于最小宽度时，顶部工具条在任何语言、工具与反馈文本下保持单行，按钮不重叠、不被挤出窗口。
  2. 最小宽度加大到能单行放下「三语中最宽的工具态 + 最长成功反馈（200px 上限）」。
  3. 画布区 Ctrl/⌘+滚轮缩放（触控板捏合同路径），每次 ×1.1 / ×0.9，范围 0.25–4；图像、标注、命中与文本/裁剪浮层同步重绘。
  4. 缩放不进撤销栈，不改导出尺寸与像素；产出续编后缩放保持。
- 授权：用户本轮指定两项改动并要求基于 dev 开 worktree；设计无待确认缺口，直接执行。

## 阶段 1：分析

影响链：主进程 `MIN_WINDOW_WIDTH` → EditorShell topbar（toolbar + actions）→ 七工具组与成功反馈；EditorWindow 的 `scale` 来源 → AnnotationStage（画布、命中、文本框、裁剪浮层）→ 导出 `pixelRatio = 1/scale`。

复现与实测（真实 Electron 渲染进程加载 `out/renderer/screenshot-editor.html`，隔离主进程脚本桩 IPC，2026-12-02）：

- 720px 内容宽、zh-CN、矩形工具、点「复制到剪贴板」：topbar 48px → 69px，撤销/重做组落到第二行。单行需要 731px。
- 工具条单行所需宽度（含 2px 组间距）：zh-CN 与 zh-TW 除裁剪外都是 535px（裁剪 283px）；en-US 矩形系 535px、马赛克 583.8px、文字 594.9px、裁剪 283px。
- 右侧产出区：复制反馈后 102px（en-US 106.2px），下载反馈后 266px（文件名被 `max-width: 200px` 截断）。实际文件名形如 `device-20261102-101010.png`，两种语言的下载反馈都超过 200px，所以 266px 是常态而不是极值。
- 合计（再加 macOS 三灯留位 80px、组间距 6px、右内边距 8px）：zh-CN 895px，zh-TW 895px，en-US 955px。Windows 和 Linux 没有三灯留位，多出 72px 余量。

原因：`MIN_WINDOW_WIDTH = 720` 只保证中文、无反馈时单行；toolbar 是 `flex: 1` + `flex-wrap: wrap`，放不下就按组换行。

缩放现状：设备编辑窗的 scale 只来自建窗 query。multi-session-browser 的缩放在它的截图插件版编辑器里（`extensions/screenshot/src/editor-entry.tsx` 挂 `<EditorWindow wheelZoom fitCanvas />`，原生编辑窗不缩放）：Ctrl/⌘+滚轮改 Stage 的 scale，范围是开窗比例的 0.25–4 倍，每格 ×1.1 或 ×0.9，普通滚轮照常滚动，续编不重置缩放（该仓库 plan 2026-11-11-双插件图标与编辑窗口修复）。

画布区滚动：`.chrome-capture-editor-canvas` 用 `align-items: center; justify-content: center` 居中。画布大于可视区时起点侧滚不到：窗 300×250、图 400×300 时左侧 50px、顶部 87.5px 不可达。放大后必然出现。

风险：缩放后标注坐标、文本框、裁剪浮层和命中必须用同一个比例（它们都读 Stage 的 `scale` prop）；导出 `pixelRatio = 1/scale` 跟着变，要核验输出像素不变；工具条变宽后窄屏放不下。

## 阶段 2：设计

工具条单行（`editorWrapper.ts`）：

- toolbar 改 `flex: 1 0 auto` + `flex-wrap: nowrap`：占满剩余宽度，但不被压到内容宽以下，换行在结构上不再可能。
- actions 改 `flex: 0 1 auto; min-width: 0`：空间不足时收缩，flash（已是 `min-width: 0; max-width: 200px; overflow: hidden; text-overflow: ellipsis`）是收缩链末端，先出省略号。
- 各工具组保持 `flex: none`。窗口不窄于最小宽度时不会触发收缩；更窄时先是反馈文本截断，再窄才轮到按钮被挤出，这条只在系统强行压窗时出现。

最小宽度（`src/main/window/screenshotEditor.ts`）：`MIN_WINDOW_WIDTH = 960`，取实测最坏值 954.9px 向上取整；空缓存缺省宽度取同值。macOS 是约束方，字体固定，余量 5px；就算某平台字体再宽几像素，结果也只是反馈文本截断，不换行。

缩放：

- `editorConstants.ts` 加 `ZOOM_MIN = 0.25`、`ZOOM_MAX = 4` 和纯函数 `nextZoom(current, deltaY)`：`deltaY < 0` 乘 1.1，否则乘 0.9，夹在范围内；`deltaY` 为 0（横向滚动）不缩放。
- `EditorWindow.tsx` 加 `zoom` state（初值 1），画布区 `<main>` 挂非 passive 的 `wheel` 监听：带 Ctrl 或 ⌘ 才处理并 `preventDefault()`，普通滚轮照常滚动。`scale = 开窗比例 × zoom` 传给 AnnotationStage。缩放不进撤销栈，续编重取图后保留。
- `editorWrapper.ts` 画布区改 `align-items: safe center; justify-content: safe center`：有剩余空间时居中，溢出时贴起点，四边都滚得到。
- `AnnotationStage.tsx` 只更新 `scale` 的注释；坐标、命中、文本框、裁剪浮层和导出都已按 `scale` 换算，不改逻辑。

不改：取图与产出 IPC、preload、`CaptureEditImagePayload` 契约、建窗 scale 算法、`fitCanvas`、三灯高度同步（单行后恒为 48px，机制保留）。

验证：

- 单测：`nextZoom` 边界；EditorWindow 的滚轮缩放（修饰键、夹限、普通滚轮不缩放、续编后保留、query 比例相乘、deltaY 为 0）；建窗 `minWidth` 与小图/空缓存宽度。
- 真实 Electron：三语 × 七工具 × 两种反馈在 960px 全部 topbar 48px、无截断、无重叠；900px 与 720px 仍单行（反馈截断）；Ctrl/⌘+滚轮缩放到上下限、普通滚轮滚动、放大后四边可达；三个缩放档导出像素一致；放大后文字框位置和裁剪输出尺寸正确。

## 阶段 3：实现

- [x] 工具条单行与最小宽度：先改建窗测试的三处宽度断言（失败），再改 `MIN_WINDOW_WIDTH = 960`、空缓存缺省宽度取同值、toolbar `flex: 1 0 auto` + `nowrap`、actions `flex: 0 1 auto; min-width: 0`。
- [x] 滚轮缩放：先写 `nextZoom` 三例和 EditorWindow 七例（五例失败），再加 `ZOOM_MIN`、`ZOOM_MAX`、`nextZoom`、`zoom` state、画布区非 passive 监听、`scale = 开窗比例 × zoom`，画布区改 `safe center`。

## 设计补充（阶段 4 发现）：导出按整数尺寸出图

真实 Electron 扫档时发现缩放到 0.8236 倍，导出是 399×300 而不是 400×300。原因在 Konva：导出位图尺寸是 `Math.floor(逻辑宽 × pixelRatio)`，原写法传 `width: stage.width()`、`pixelRatio: 1 / scale`，两者相乘本应等于图像宽，但比例不是二进制小数时会落到 `N − ε`，被 floor 成 `N − 1`。

这不只是缩放带来的问题。用改动前的代码实测：开窗比例 `0.23291666666666666`（1080×2400 截图在 1280×775 工作区）导出成 1079×2400。按同一算式推算，54 组常见「显示器 × 手机截图」里 9 组少 1px，42 个缩放档里 3 个少 1px。

修法（`AnnotationStage.tsx` exportPng）：导出时把 Stage 临时归 1 倍，导出画布取视口图像尺寸，`pixelRatio: 1`，`finally` 里还原比例。尺寸全程是整数，变换是单位矩阵，不再做浮点乘法。这是「缩放不改导出尺寸与像素」这条要求自己的缺口，所以在本任务内修；既有的开窗比例情形走同一段代码，一并消除。

## 阶段 4：测试

- 单测：编辑器相关 4 个文件 57 例通过（建窗 16、常量 15、工具条 8、EditorWindow 18；新增 10 例）。typecheck、lint、prettier 通过。全仓 1726 通过、8 跳过。首轮全仓与真实 Electron 核验台并行时，`App.logcat.test.tsx` 的「dock 展开后窗口收窄到不足时自动隐藏」一例失败；单文件跑（39 例）和全仓复跑都通过，已记录 issue，未改。
- 真实 Electron（隔离主进程脚本加载 `out/renderer/screenshot-editor.html`，桩 IPC，`sendInputEvent` 注入真实鼠标与滚轮）：
  - 工具条：960px 下三语 × 各语言最宽工具 × 复制/下载反馈共 18 例，topbar 都是 48px，单行、无重叠、产出钮在窗内。900px 与 720px 仍单行，反馈文本分别缩到 145px、25px。600px 才把产出钮挤出窗外，这比工具条 + 产出钮 + 留位还窄，正常使用到不了。
  - 缩放：普通滚轮 3 格不缩放；Ctrl+滚轮一格 400×300 → 440×330；再 20 格到 1600×1200（4 倍上限），左上角 scroll 0 时贴齐、滚到底右下角贴齐；放大态下普通滚轮照常滚动；40 格到 100×75（0.25 倍下限），四周间距相等。
  - 导出：矩形标注在 1 倍、4 倍、0.25 倍导出都是 400×300，像素一致且字节相同。三个开窗比例（1；`0.23291666666666666` 配 1080×2400；`0.3161458333333333` 配 1080×1920）各扫 42 个缩放档，导出尺寸全部等于视口，同一轮内字节相同。马赛克标注在三个缩放档的字节也相同。
  - 放大后编辑：4 倍下文字框位置 (120, 80) = 图像坐标 (30, 20) × 4，字号 168 = 42 × 4；裁剪 (40, 30)–(160, 120) 的确认条在选区下方 6px、落在画布内，导出 120×90，撤销后视口还原。
  - 画布像素密度：Retina 下画布位图 800px 对应 400px 显示宽，放大后清晰度不受影响。

## 阶段 5：评审

按 `review-checklist.md` 十一项过完整 diff。没有重复代码、权限或事务问题；缩放监听用函数式 `setZoom`，没有过期闭包；`nextZoom` 对 `deltaY` 为 0、`-0` 有处理；改动都能对应到要求；分级 M 没有偏低（不动 IPC、权限和共享契约，`screenshot-editor.ts` 只改了一行注释）。

只记录、不修：

- [触控板缩放粒度](../notes/issue/2026-12/2026-12-02-编辑器触控板缩放粒度.md)：每个滚轮事件固定 ×1.1 或 ×0.9，不看位移大小，连续小位移事件一下就到上下限。
- [缩放没有提示，也回不到 100%](../notes/issue/2026-12/2026-12-02-编辑器缩放无提示与回正.md)。
- [960px 最小宽度在窄屏和分屏下的边界](../notes/issue/2026-12/2026-12-02-编辑窗最小宽度边界.md)。
- [App.logcat 一例偶发失败](../notes/issue/2026-12/2026-12-02-AppLogcat自动隐藏用例偶发失败.md)。

## 阶段 6：回写

- [x] [功能报告](../notes/summary/2026-12/2026-12-02-screenshot-editor-toolbar-zoom.md)、经验三篇（[Konva 导出尺寸取整](../notes/learn/2026-12/2026-12-02-konva导出尺寸取整.md)、[滚动容器居中溢出](../notes/learn/2026-12/2026-12-02-滚动容器居中溢出.md)、[Electron 真实渲染核验台](../notes/learn/2026-12/2026-12-02-Electron真实渲染核验台.md)）、问题四篇；计划状态 completed；book:index 与 release-check 通过。
