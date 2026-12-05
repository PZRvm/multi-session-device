---
description: 把版本门禁、打包、Sparkle 嵌入与签名、附件校验和原子发布迁移到 electron-release-kit，保留自持原生桥、主进程安装许可与 asar 校验；本地验证结果与待办
---

# 发布链接入 electron-release-kit 总结

## 背景

ADR-009 之后发布链仍全部放在 `scripts/` 里：另一份正式打包配置、放框架并编译桥的钩子、appcast 签发、附件合并校验、草稿发布，以及工作流里一套已经停用的预览版路径。这套机制已经沉淀为独立工具包 electron-release-kit，多会话浏览器用它发布过正式版本。本次让多开模拟器也改用它。

## 变更内容

- **调用入口**：[release.yml](../../../../.github/workflows/release.yml) 缩成一次调用。更新入口开关与 CI 下载源以环境变量前缀写在 `build-command`、`install-command` 里；测试只在 macOS 上跑。
- **打包配置**：[electron-builder.yml](../../../../electron-builder.yml) 成为唯一的打包配置，`app.asar` 的收录范围固定为 `package.json`、`out/`、`resources/` 与生产依赖。[release-kit.config.json](../../../../release-kit.config.json) 声明两个发布目标、发布说明路径、自定义桥与 Electron headers 的 SHA-256。
- **删除**：`scripts/` 下 8 个发布脚本、`build/sparkle/sdk.json`、预览版说明模板 `.github/release-notes.md`，以及开发依赖 `electron-sparkle` 和它的 `overrides`。
- **保留**：[bridge.m](../../../../native/sparkle/bridge.m) 与主进程的更新协调代码不动。[verify-packaged-asar.mjs](../../../../scripts/verify-packaged-asar.mjs) 改为 `afterPack` 钩子，按 `context` 定位 `app.asar`。
- **工具包侧**：electron-release-kit 1.2.0 增加 `targets`（macOS Intel 包可选），把所有步骤统一到 bash，并在构建前关闭 git autocrlf；本项目最终依赖 1.2.1（修正了 1.2.0 里 `erk publish` 的错误）。

## 为什么这样选

- 工具包自带的最小桥拿不到安装许可，不满足 ADR-009，所以桥源码留在本仓库，经 `sparkle.bridge` 交给工具包编译。
- 更新入口开关是编译期常量，源码默认关闭是有意的。工具包不给构建步骤注入环境变量，所以放在调用处的命令前缀里，不改源码默认值。
- asar 校验挂在 `afterPack` 上：工具包的工作流没有“打包之后”的步骤，钩子是唯一能同时覆盖本地与 CI 的位置。
- `files` 用正向列表而不是排除列表：它就是历次正式包的收录范围，也不依赖对隐藏目录的排除。

## 结果

- **静态门禁**：`npm run typecheck`、`npm run lint`、`npm test` 通过（137 个测试文件、1,740 项通过，4 个硬件真机冒烟文件按基线跳过）。
- **本地真实打包**（临时密钥对，`CSC_FOR_PULL_REQUEST=true`）：`erk build --mac --arm64` 与 `erk mac-artifacts arm64` 通过。`codesign --verify --deep --strict` 通过且签名为 adhoc；`bridge.node` 为 arm64 并链接 Sparkle 2.10.1；`Info.plist` 的 feed 地址与更新策略和迁移前一致，公钥取自构建时的 `SPARKLE_PUBLIC_ED_KEY`；打包进主进程的更新入口开关为开启；asar 校验钩子通过；appcast 的 EdDSA 签名用同一公钥反向验证通过；`hdiutil verify` 通过。
- **与线上 1.0.4 正式包对比**：`app.asar` 的 6,880 个条目路径完全一致，除 `package.json` 外逐字节相同（旧包多一段 `electron-sparkle` 的 `overrides`）；`app.asar.unpacked/resources` 的 4 个文件哈希一致；应用包内的差异只在 Sparkle 框架内部（2.9.6 → 2.10.1）与许可证位置。
- **汇总校验**：macOS 真实产物加合成的 Windows 产物交给 `erk collect` 通过（7 个附件）；产物目录里多出一个 Intel 构建时被拒绝。
- **GitHub 演练**（2026-12-05，`workflow_dispatch`，提交 `88c606a`）：只启动 `构建 mac-arm64` 与 `构建 win-x64` 两个构建任务；macOS 上测试 137 个文件、1,740 项通过；两个平台的 asar 校验钩子都执行；`collect` 汇总 7 个附件并生成 `SHA256SUMS.txt`。演练没有创建标签或 Release。
- **演练产物核对**：appcast 的签名用仓库变量里的正式公钥验证通过，包内 `SUPublicEDKey` 与正式公钥一致；CI 打的 mac 包与线上 1.0.4 对比，`app.asar` 仍只有 `package.json` 一处不同，应用包的差异仍只在 Sparkle 框架内部与许可证位置；Windows `latest.yml` 指向 `multi-session-device-1.0.4-win-x64-setup.exe`，大小与 SHA-512 和安装包一致。
- **正式发布**（2026-12-05）：第一次发布在“发布”步骤失败，原因是 kit 1.2.0 的 `erk publish` 引用了未声明的 `targets`；版本门禁和两个构建成功，报错发生在调用 GitHub 之前，线上没有留下标签、草稿或 Release。kit 1.2.1 修正后 `dev` 升级依赖，重新合并 `dev → main`（#14），v1.0.5 发布成功并成为 Latest。教训见[演练覆盖不到发布命令](../../learn/2026-12/2026-12-05-publish-path-needs-injected-test.md)。
- **发布后核对**：Latest 提供的两份更新清单都指向 1.0.5；按 appcast 地址下载的更新 ZIP 用正式公钥验签通过；`SHA256SUMS.txt` 的 7 行与 GitHub 报告的附件摘要逐项一致；Release 正文里的安装包清单只列 macOS Apple Silicon 与 Windows x64。

- **真实升级**：v1.0.5 发布后，维护者用已安装的 1.0.4 检查更新并升级成功（2026-12-05）。不再使用的仓库变量 `ENABLE_STABLE_APP_UPDATES` 与迁移前的本地备份随后删除。

## 后续事项

- 审查记录的一条待办：[releaseInputs.paths 范围过宽](../../issue/2026-12/2026-12-05-release-inputs-paths-too-broad.md)。

[迁移计划](../../../plans/2026-12-05-electron-release-kit-migration.md) · [ADR-010](../../../docs/decisions/ADR-010-release-pipeline-electron-release-kit.md)
