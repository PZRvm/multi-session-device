---
description: 采用 electron-sparkle 提供 Sparkle 框架与签名 CLI，保留自持原生桥接入标准更新窗口并维持主进程安装门禁
---

# Sparkle 迁移至 electron-sparkle 与标准更新窗口

状态：采用，2026-12-04。前序框架决策见 [ADR-008](ADR-008-app-update-engines.md)。

> 2026-12-05 补充：第 1、3 条里的打包与发布部分（`electron-sparkle` 依赖、`scripts/` 下的发布脚本、`build/sparkle/sdk.json`）已由 [ADR-010](ADR-010-release-pipeline-electron-release-kit.md) 取代；第 2 条的标准窗口与安装门禁继续有效。下文保留作出决定时的事实。

## 背景与问题

此前项目在打包和生成 `appcast` 时手工下载 `Sparkle-2.10.1.tar.xz`、复制框架并通过 `codesign --force --deep --sign -` 整包重签，macOS 端则由自定义 HTML 子窗口呈现更新详情。随着 `electron-sparkle` 包发布以及兄弟项目 `multi-session-browser` 完成迁移，需要统一由 `electron-sparkle` 提供 Sparkle 框架（2.9.6）、第三方许可证和官方 `sign-update` 工具，并将 macOS 更新交互切换为 Sparkle 原生标准窗口（`SPUStandardUserDriver`）。

经验证，`electron-sparkle@0.2.0` 自带原生桥的 `setBeforeRelaunchHandler` 在回调拒绝或抛出异常后仍会继续重启应用，且不覆盖下载后普通退出取消保护；而本应用在重启前必须完成设备任务忙态检查、存储健康核对、自有 AVD 正常停机与投屏流清理。同时本项目当前锁定 `electron` `39.8.10`，低于 `electron-sparkle@0.2.0` 声明的 `peerDependencies`（`>=42`）。

## 决策

1. **包管理与资产边界**：将 `electron-sparkle@0.2.0` 列入 `devDependencies`，并通过 `package.json` 顶层 `overrides` 将其 `electron` 依赖对齐 `$electron`（维持 `39.8.10` 不升大版本）。`afterPack` 钩子调用 `electron-sparkle/electron-builder` 写入 `Sparkle.framework` 与 `Sparkle-LICENSE.txt` 后，移除 `Contents/Frameworks/electron_sparkle.node`，只编译并放入链接同位置 `Sparkle.framework` 的项目自持 `bridge.node`；`verify-packaged-asar.mjs` 阻止 `node_modules/electron-sparkle/` 进入 `app.asar`。
2. **原生标准窗口与安装门禁**：升级 `native/sparkle/bridge.m` 接入 `SPUStandardUserDriver`，将版本说明、下载进度与重启提示交由 Sparkle 标准窗口展示，但按钮仅向主进程发送 `user-download` / `user-install` / `user-cancel` 意图事件。`foundReply` 与 `readyReply` 继续留在原生桥内，仅当主进程通过 `canInstall()`、`busy()`、`save()` 与 `beforeInstall()` 后才调用 `install`；保存失败、忙态或普通退出均先发送 `cancel` 并等待回执。
3. **签名与 CI 适配**：`scripts/sparkle-appcast.mjs` 改用 `electron-sparkle` 内置 `sign-update` CLI 对归档签名。正式发布配置 `scripts/electron-builder-release.cjs` 设置 `mac.identity = '-'` 与 `hardenedRuntime = false`，由 electron-builder 在 `afterPack` 之后执行由内向外的 ad-hoc 签名；由于 `.github/workflows/release.yml` 由 `pull_request` 触发（CI 存在 `GITHUB_BASE_REF`），macOS 正式打包步骤显式设置 `CSC_FOR_PULL_REQUEST: 'true'` 防止跳过 ad-hoc 签名，并校验 `.app` 签名、产物布局及架构。
4. **不变边界**：沿用现有 `appId`、GitHub `appcast-arm64.xml` 地址、EdDSA 公私钥体系以及 Windows x64 `electron-updater` + NSIS 更新链路。

## 后果

- 不再依赖外部下载 Sparkle 压缩包，CI 与本地发布构建仅需从官方制品获取当前 Electron 版本的头文件用于编译 `bridge.node`。
- 后续若升级 `electron-sparkle` 或 `electron` 版本，须同步核对 `build/sparkle/sdk.json` 中的 Electron 头文件校验和，并复验两版升级与保存失败拦截行为。

[开发计划](../../plans/2026-12-04-electron-sparkle-migration.md)
