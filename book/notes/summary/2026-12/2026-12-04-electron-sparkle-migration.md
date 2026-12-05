---
description: 将 macOS Sparkle 更新迁移至 electron-sparkle（标准更新窗口与官方工具），保留主进程安装门禁并适配 CI 流程
---

# electron-sparkle 迁移与 CI 适配总结

## 背景

项目原先自行下载 `Sparkle-2.10.1.tar.xz` 并在 `afterPack` 阶段手动拷贝框架和执行深度重签，macOS 更新界面由 Electron 自定义 HTML 弹窗呈现。参考兄弟项目 `multi-session-browser` 已完成向 `electron-sparkle@0.2.0` 的迁移，本次将 `multi-session-device` 的 Sparkle 打包与签名工具替换为 `electron-sparkle`，macOS 端切换为原生 `SPUStandardUserDriver` 更新窗口，并同步适配 GitHub Actions 发布流水线。

## 变更内容

- **依赖与 ASAR 边界**：在 [package.json](../../../../package.json) 中将 `electron-sparkle@0.2.0` 加入 `devDependencies`，并通过 `overrides` 将其 `electron` peer 依赖对齐 `$electron`（维持 Electron `39.8.10`）；在 [verify-packaged-asar.mjs](../../../../scripts/verify-packaged-asar.mjs) 增加 `node_modules/electron-sparkle/` 禁止入包校验。
- **原生桥与主进程协调**：参考 `multi-session-browser`，在 [bridge.m](../../../../native/sparkle/bridge.m) 中集成 `SPUStandardUserDriver` 与 `present` 指令（保留本项目的 `MSDSparkleTestBuild` 标记），标准窗口按钮仅发射 `user-download` / `user-install` / `user-cancel` 意图事件；在 [macSparkle.ts](../../../../src/main/updates/macSparkle.ts) 与 [updates.ts](../../../../src/main/updates.ts) 接入标准窗口路由，同时保留 R2 候选版本变更回退与 `canInstall()`、`busy()`、`save()` 安装前门禁及普通退出取消保护。Windows x64 的 `electron-updater`、HTML 详情窗与原生确认保持不变。
- **打包与 appcast 工具**：更新 [sdk.json](https://github.com/PZRvm/multi-session-device/blob/c283f02ef677ab8dc8ecfa93e696e9176b24f490/build/sparkle/sdk.json) 与 [build-sparkle.mjs](https://github.com/PZRvm/multi-session-device/blob/c283f02ef677ab8dc8ecfa93e696e9176b24f490/scripts/build-sparkle.mjs)，移除手工下载 Sparkle 压缩包逻辑，改为基于 `electron-sparkle` 暂存的 `Contents/Frameworks` 编译项目 `bridge.node`；更新 [prepare-mac-sparkle.cjs](https://github.com/PZRvm/multi-session-device/blob/c283f02ef677ab8dc8ecfa93e696e9176b24f490/scripts/prepare-mac-sparkle.cjs) 调用 `electronSparkle(context)` 放置 Sparkle `2.9.6` 框架和许可证，删除冗余 `electron_sparkle.node`，并写入 `SUShowReleaseNotes=true` 与 `SUEnableJavaScript=false`；更新 [sparkle-appcast.mjs](https://github.com/PZRvm/multi-session-device/blob/c283f02ef677ab8dc8ecfa93e696e9176b24f490/scripts/sparkle-appcast.mjs) 调用 `electron-sparkle sign-update` 签名并校验包内组件；更新 [electron-builder-release.cjs](https://github.com/PZRvm/multi-session-device/blob/c283f02ef677ab8dc8ecfa93e696e9176b24f490/scripts/electron-builder-release.cjs) 启用 `mac.identity = '-'`、`hardenedRuntime = false` 由内向外 ad-hoc 签名。
- **CI 发布流程**：更新 [release.yml](../../../../.github/workflows/release.yml) 的 `Package stable Mac and verify the app` 步骤，添加 `CSC_FOR_PULL_REQUEST: 'true'` 防止 PR 合并上下文跳过 ad-hoc 签名，并增加 `codesign --verify --deep --strict`、框架/桥/许可证存在性、`electron_sparkle.node` 缺席、`lipo -archs arm64` 与清理 `latest-mac.yml` / macOS `blockmap` 检查。

## 验证结果

- **静态检查与单元测试**：新增 [macSparkle.test.ts](../../../../src/main/__tests__/macSparkle.test.ts)（4 组用例覆盖 `present()`、标准窗口意图事件、R2 换版、`canInstall/busy/save` 拦截、`before-quit` 取消与 Windows 回归）；`npm run typecheck`、`npm run lint`（0 警告）与 `npm test`（137 个测试文件、1,740 项通过；4 个硬件真机冒烟文件按基线跳过）全部通过。
- **macOS ARM64 隔离打包与签名实测**：模拟 CI 环境（`GITHUB_BASE_REF=main`、`CSC_IDENTITY_AUTO_DISCOVERY=false`、`CSC_FOR_PULL_REQUEST=true`）使用临时 Ed25519 密钥完成 `90.0.1` 测试包构建与签名验证：`codesign --verify --deep --strict` 通过且 `Signature=adhoc`，`bridge.node` 架构为 `arm64` 并链接 `Sparkle.framework`，`Sparkle.framework` 与 `Sparkle-LICENSE.txt` 就位且无 `electron_sparkle.node`，`verify-packaged-asar.mjs`（6,876 个文件）与 `hdiutil verify` 通过，`sparkle-appcast.mjs` 成功签出并校验 `appcast-arm64.xml`。

## 后续事项

- 本机默认 `xcode-select` 路径存在未确认的 Xcode 许可提示，本次本地打包验证通过临时 `DEVELOPER_DIR=/Library/Developer/CommandLineTools` 完成；GitHub Actions `macos-15` 运行环境及实际双版本在线升级弹窗交互待下次稳定版发布或真机隔离联调时继续观察。

[迁移计划](../../../plans/2026-12-04-electron-sparkle-migration.md) · [ADR-009](../../../docs/decisions/ADR-009-electron-sparkle-standard-ui.md)
