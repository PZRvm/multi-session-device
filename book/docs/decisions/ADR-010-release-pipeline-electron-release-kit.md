---
description: 发布链交给 electron-release-kit（版本门禁、打包、Sparkle 嵌入与签名、附件校验、原子发布），项目保留自持原生桥、主进程安装许可与 asar 校验
---

# 发布链接入 electron-release-kit

状态：采用，2026-12-05。更新框架与安装许可的决策见 [ADR-008](ADR-008-app-update-engines.md) 与 [ADR-009](ADR-009-electron-sparkle-standard-ui.md)，两者的安装许可语义不变。

## 背景与问题

ADR-009 之后，发布链仍然全部放在本仓库：`electron-builder-release.cjs` 另存一份正式打包配置，`prepare-mac-sparkle.cjs` 放框架并编译桥，`sparkle-appcast.mjs` 签发 appcast，`update-assets.mjs` 与 `publish-update-release.mjs` 合并校验附件、建草稿再公开，`release.yml` 还带着一套已经停用的预览版路径。这些步骤与任何基于 electron-builder 的 Electron 项目相同，留在业务仓库里只能服务一个产品，安全相关的校验（SDK 与 headers 的 SHA-256、官方签名工具、附件对账）也要在这里单独维护。

同一套机制已经沉淀为独立工具包 [electron-release-kit](https://github.com/PZRvm/electron-release-kit)：一个 npm 包加一个 GitHub Actions 可复用工作流，由本项目的维护者维护，多会话浏览器已用它发布过正式版本。

工具包自带的原生桥是最小设计，直接使用官方 `SPUStandardUserDriver`，只上报几个关键事件。它拿不到“扣住安装回复、等主进程完成设备检查与保存再放行”和“普通退出时取消已暂存的更新”这两项能力，而这两项是 ADR-009 的决定本体。因此项目不能换成工具包的桥。

## 决策

1. **发布链整体交给工具包**：`release.yml` 只保留一次调用。版本门禁、macOS arm64 与 Windows x64 打包、Sparkle SDK 与 Electron headers 的下载校验、编译桥、嵌入框架、写 plist、ad-hoc 签名、appcast、附件校验与原子发布都由工具包完成。
2. **打包配置只留一份**：正式打包需要的值（`mac.identity: '-'`、`hardenedRuntime: false`、`dmg` + `zip`、GitHub 发布地址）并入 `electron-builder.yml`，`app.asar` 的收录范围固定为 `package.json`、`out/`、`resources/` 与生产依赖。
3. **项目保留三样东西**：`native/sparkle/bridge.m`（经 `sparkle.bridge` 交给工具包编译）、主进程的安装许可与退出取消保护、`scripts/verify-packaged-asar.mjs`（改为 `afterPack` 钩子，本地与 CI 都执行）。
4. **发布目标与 headers 由项目声明**：`release-kit.config.json` 的 `targets` 去掉 `mac-x64`；Electron headers 的 SHA-256 继续由项目钉死，版本自动取已安装的 Electron，升级 Electron 后必须重新核对校验和。
5. **构建期开关写在调用处**：更新入口的编译期常量靠 `MSD_UPDATE_HEADER` / `MSD_UPDATE_SETTINGS` 打开，CI 下载源靠环境变量改回官方源。两者都写在 `release.yml` 的命令前缀里，源码默认值不动。

## 后果

变好的部分：发布链只有一份实现；安全相关的校验不再在本仓库维护，工具包自己的 CI 持续验证；预览版路径、`ENABLE_STABLE_APP_UPDATES` 变量和 `electron-sparkle` 依赖一并移除。

接受的变化：

- 应用内的 Sparkle 框架从 2.9.6 变为 2.10.1，许可证位置从 `Contents/Resources/ThirdPartyLicenses/Sparkle-LICENSE.txt` 变为 `Contents/Resources/sparkle/LICENSE`。
- 主程序写入基于 appId 派生的稳定 `LC_UUID`。
- Windows 安装包改名为 `multi-session-device-<版本>-win-x64-setup.exe`，校验和文件改名为 `SHA256SUMS.txt`；GitHub Release 标题变为 `多开模拟器 v<版本>`，正文追加源码提交与安装包说明。
- 本地 macOS 打包（`build:unpack`、`build:win`、`build:mac`）需要同时提供 Sparkle 公钥与私钥；隔离测试包改用工具包的试用构建（`ERK_KIT_CONFIG` 指向另一份配置）。
- `electron-release-kit` 与被调用的工作流必须属于同一个 major，跨 major 升级时两边一起改。

保持不变的部分：更新源地址、appId、EdDSA 密钥对、DMG 与 zip 的文件名、Release 附件的种类，以及主进程的更新协调代码。已安装的 1.0.4 沿原更新源升级，不需要迁移。

[开发计划](../../plans/2026-12-05-electron-release-kit-migration.md)
