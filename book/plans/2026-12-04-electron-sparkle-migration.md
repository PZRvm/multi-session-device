---
description: 将 macOS Sparkle 更新迁移至 electron-sparkle（标准更新窗口与官方工具），并保留主进程安装授权及适配器 CI 流程
status: completed
---

# electron-sparkle 迁移与 CI 适配

分级 **L**。跨原生桥接、主进程更新协调、macOS 打包签名与 CI 发布工作流，并涉及应用安装授权与普通退出门禁（始终 L 级域）。

## Step 0 · 需求简报

- **背景**：当前项目在打包和生成 appcast 时手动下载 `Sparkle-2.10.1.tar.xz`、复制 `Sparkle.framework`、使用 `codesign --force --deep --sign -` 整包重签，并在 macOS 上使用自定义 HTML 子窗口展示更新详情。参考项目 `multi-session-browser` 已迁移至 `electron-sparkle@0.2.0`：由 npm 包统一提供 Sparkle 框架、许可证与官方签名工具，并在 macOS 启用原生 `SPUStandardUserDriver` 标准更新窗口，同时通过项目自持的原生桥保留宿主安装授权与普通退出取消门禁。
- **范围**：
  - **影响**：`package.json` / `package-lock.json`、`native/sparkle/bridge.m`、`src/main/updates/macSparkle.ts`、`src/main/updates.ts`、`build/sparkle/sdk.json`、`scripts/build-sparkle.mjs`、`scripts/prepare-mac-sparkle.cjs`、`scripts/electron-builder-release.cjs`、`scripts/sparkle-appcast.mjs`、`scripts/verify-packaged-asar.mjs`、`.github/workflows/release.yml`、单元测试（`src/main/__tests__/`），以及 `book/` 计划、决策、总结、经验与工作流文档。
  - **不影响**：Windows x64（`electron-updater`、NSIS、`latest.yml`、`src/main/updates/details.ts` HTML 详情窗及原生确认对话框）、本地默认 `electron-builder.yml` Preview 与 `npm run build:mac`（保留 `scripts/adhoc-sign-mac.cjs`）、renderer 更新入口组件（`UpdateEntry.tsx`）、Electron 主版本（维持 `39.8.10`）、GitHub feed 地址（`appcast-arm64.xml`）、正式 EdDSA 公私钥对、macOS x64/Intel 支持、既有未提交议题文件。不执行远程 git push 或发布版本。
  - **边界**：macOS 仅支持 arm64；`electron-sparkle` 仅作为 `devDependencies`（配合 `overrides` 对齐 Electron `39.8.10`，不进入 `app.asar`）；打包钩子在放置框架和许可证后删除上游 `Contents/Frameworks/electron_sparkle.node`（因 `electron-sparkle@0.2.0` 的 `setBeforeRelaunchHandler` 在回调拒绝后仍会继续重启且无法保证设备保存/AVD 停机/普通退出取消门禁）；Sparkle 框架（2.9.6）、许可证与 `sign-update` CLI 均由 `electron-sparkle@0.2.0` 提供。
- **需求**：使用 `electron-sparkle@0.2.0` 取代手工下载 Sparkle SDK 与签名工具；通过项目原生桥接入 `SPUStandardUserDriver` 原生更新窗口，同时保留 `canInstall()` / `busy()` / `save()`（设备存储健康、写队列结算、自有 AVD 停机、投屏流关闭）安装授权门禁和普通退出取消保护；正式发布构建改用 electron-builder 由内向外 ad-hoc 签名（`identity: '-'`、`hardenedRuntime: false`），并在 `.github/workflows/release.yml` 中启用 `CSC_FOR_PULL_REQUEST: 'true'` 及完整性断言。

## Phase 1 · 影响分析与风险

| 模块 | 影响文件 | 风险与处理 |
| --- | --- | --- |
| 依赖管理 | `package.json`, `package-lock.json` | `electron-sparkle@0.2.0` 声明 `peerDependencies: electron >=42`，而本仓库锁定 `electron: 39.8.10`；通过 `overrides` 锁定 `$electron` 并将其放在 `devDependencies`，避免升级 Electron 或把 11.5 MB Sparkle 压缩包打入 `app.asar`。 |
| 原生桥与主进程 | `native/sparkle/bridge.m`, `src/main/updates/macSparkle.ts`, `src/main/updates.ts` | 原生窗口按钮不得绕过主进程安装门禁；保留 `MSDSparkleTestBuild`、R2 `download(expectedVersion)` 候选换版保护与 `deps.canInstall()` 守卫。 |
| 打包与签名 | `build/sparkle/sdk.json`, `scripts/build-sparkle.mjs`, `scripts/prepare-mac-sparkle.cjs`, `scripts/electron-builder-release.cjs`, `scripts/sparkle-appcast.mjs`, `scripts/verify-packaged-asar.mjs` | 删除 `electron_sparkle.node` 后在 `Contents/Frameworks` 链接 `Sparkle.framework` 编译项目 `bridge.node`；正式发布启用 `identity: '-'` 与 `hardenedRuntime: false`，由 electron-builder 完成由内向外签名。 |
| CI 发布工作流 | `.github/workflows/release.yml` | `release.yml` 由 `pull_request` 触发，CI 环境含 `GITHUB_BASE_REF`；不设置 `CSC_FOR_PULL_REQUEST: 'true'` 会导致 electron-builder 静默跳过 macOS `identity: '-'` 签名。 |

## Phase 2 · 设计

- **权限与安全边界**：IPC 仍只接受已登记主窗或设置窗的本地顶层 frame 且无多余参数（`trusted()`）；macOS 标准窗口的「下载」与「安装并重启」按钮只向 JS 发射 `user-download` / `user-install` 意图事件，`foundReply` 与 `readyReply` 留在原生桥内，仅当主进程完成 `canInstall()`、`busy()`、`save()` 与 `beforeInstall()` 门禁后才通过 `command('install', version)` 放行；普通退出经 `before-quit` 拦截并等待原生 `cancel()` 回执。
- **通知与界面表现**：macOS 发现更新、版本说明、下载进度与安装重启提示交由 Sparkle 原生 `SPUStandardUserDriver` 窗口展示；最新版本提示与错误提示沿用主进程 `dialog.showMessageBox`（本地化三语文案）；Windows x64 维持 `showUpdateDetails` HTML 子窗口与原生确认框。
- **测试点**：
  1. `macSparkle` 单元与集成测试：`present()` 状态校验、`user-download` / `user-install` / `user-cancel` 生命周期、R2 换版保护、安装门禁失败回退与取消、`before-quit` 阻塞直至取消完成、Windows `electron-updater` 路径回归。
  2. 静态门禁：`npm run typecheck`、`npm run lint`、`npm test`、`npm run book:release-check`。
  3. 真实 macOS arm64 隔离打包与签名演练（模拟 CI `GITHUB_BASE_REF=main CSC_IDENTITY_AUTO_DISCOVERY=false CSC_FOR_PULL_REQUEST=true` + 临时 Ed25519 密钥）：核验 `codesign --verify --deep --strict`、`Signature=adhoc`、`lipo -archs`、`otool -L`、`Sparkle.framework`、许可证、不含 `electron_sparkle.node`、`verify-packaged-asar.mjs`（不含 `electron-sparkle`）、`hdiutil verify` 与 `sparkle-appcast.mjs` 签名校验。

## Todo List

- [x] Step 0—Phase 2：完成需求简报、影响分析与设计定稿
- [x] Phase 3：安装 `electron-sparkle@0.2.0` 开发依赖并配置 `overrides`
- [x] Phase 3：升级 `native/sparkle/bridge.m`、`macSparkle.ts` 与 `updates.ts`
- [x] Phase 3：更新打包脚本、`sparkle-appcast.mjs`、`verify-packaged-asar.mjs` 与 `.github/workflows/release.yml`
- [x] Phase 4：补充单元测试并完成静态检查、全量测试与 macOS 真实打包验签
- [x] Phase 5 & 6：执行代码审查（只记不改）与书册回写、索引刷新

## 验收结果

- `npm run typecheck`、`npm run lint`（0 警告）与 `npm test`（137 个测试文件、1,740 项通过；4 个硬件真机冒烟文件按基线跳过）全部通过。
- 模拟 GitHub Actions PR 合并环境（`GITHUB_BASE_REF=main`、`CSC_IDENTITY_AUTO_DISCOVERY=false`、`CSC_FOR_PULL_REQUEST=true`）下完成 `90.0.1` 隔离包打包、`codesign --verify --deep --strict`、`Signature=adhoc`、`lipo -archs`（`arm64`）、`otool -L`、`verify-packaged-asar.mjs`（6,876 个文件）、`hdiutil verify` 及 `sparkle-appcast.mjs` 签名验证。
- Phase 5 按检查表复核全量 diff，未发现阻塞或遗留缺陷。相关决策与总结见 [ADR-009](../docs/decisions/ADR-009-electron-sparkle-standard-ui.md) 与 [迁移总结](../notes/summary/2026-12/2026-12-04-electron-sparkle-migration.md)。
