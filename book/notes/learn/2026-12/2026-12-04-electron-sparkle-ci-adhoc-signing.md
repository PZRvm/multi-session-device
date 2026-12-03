---
description: 记录 electron-builder 在 PR 触发 CI 中跳过 macOS ad-hoc 签名的条件与 electron-sparkle 作为 devDependencies 的边界约束
tags: [electron-sparkle, electron-builder, ci, macOS, codesign]
---

# electron-sparkle 接入 CI 的签名与依赖边界

## 1. PR 触发的 CI 必须设置 `CSC_FOR_PULL_REQUEST=true` 才会执行 ad-hoc 签名

`.github/workflows/release.yml` 由 `pull_request`（`closed` + `merged`）触发，因此 GitHub Actions runner 会注入 `GITHUB_BASE_REF`。`app-builder-lib` 在 `macCodeSign.isSignAllowed()` 中检测到 `GITHUB_BASE_REF` 非空时，即便 `mac.identity` 显式设为 `'-'` 且 `CSC_IDENTITY_AUTO_DISCOVERY=false`，若未同时设置 `CSC_FOR_PULL_REQUEST=true`，仍会静默跳过整个 `.app` 的签名阶段。

因此将签名职责从自定义 `codesign --force --deep --sign -` 钩子移交给 `electron-builder` 由内向外签名时，必须在 macOS 打包步骤的环境变量中显式配置 `CSC_FOR_PULL_REQUEST: 'true'`，并紧接 `codesign --verify --deep --strict` 断言，避免产出未签名应用。

## 2. `electron-sparkle` 应作为 `devDependencies` 并移除上游 `electron_sparkle.node`

1. `electron-sparkle@0.2.0` 的 `dist/` 内含 11.5 MB 的 `Sparkle-2.9.6.zip` 与双架构原生节点模块。仅在打包与 `sign-update` 阶段调用它时，应将其放在 `devDependencies`（本仓库锁定 Electron `39.8.10`，配合顶层 `overrides` 将其 `electron` peer 依赖对齐 `$electron`），并在 `verify-packaged-asar.mjs` 中禁止 `node_modules/electron-sparkle/` 进入 `app.asar`。
2. `electron-sparkle@0.2.0` 自带 `electron_sparkle.node` 的 `setBeforeRelaunchHandler` 在回调拒绝后仍会继续重启且不处理下载后普通退出取消。使用自定义 `bridge.m` 接入 `SPUStandardUserDriver` 时，必须在 `electronSparkle(context)` 放完框架与许可证后删除 `Contents/Frameworks/electron_sparkle.node`，并在 `sparkle-appcast.mjs` 与 CI 中断言其缺席。
