---
description: 把版本门禁、打包、Sparkle 嵌入与签名、附件校验和原子发布交给 electron-release-kit，项目只保留自持原生桥、主进程安装许可与 asar 校验
status: completed
---

# 发布链接入 electron-release-kit

分级 **L**。跨打包配置、CI 发布工作流与原生桥的构建来源，删除 `scripts/` 下整块自研发布链。多会话浏览器已按同一方案迁移并发布（v1.1.15），本计划走同一路径。

## Step 0 · 需求简报

- **背景**：项目在 `scripts/` 下自研了一整套发布链：`prepare-mac-sparkle.cjs` 借 `electron-sparkle` 放入 Sparkle 2.9.6 并编译桥，`sparkle-appcast.mjs` 签发并校验 appcast，`update-assets.mjs` 与 `publish-update-release.mjs` 合并校验附件、创建草稿再原子公开，`electron-builder-release.cjs` 另存一份正式打包配置，`release.yml` 用仓库变量 `ENABLE_STABLE_APP_UPDATES` 在预览版与稳定版两条路径之间切换。这套机制与任何基于 electron-builder 的 Electron 项目相同，已沉淀为独立工具包 [electron-release-kit](https://github.com/PZRvm/electron-release-kit)（npm 同名包加一个 GitHub Actions 可复用工作流），由本项目维护者维护。
- **范围**：
  - **影响**：`package.json` / `package-lock.json`、`electron-builder.yml`、`.github/workflows/release.yml`、`scripts/`（删除 8 个发布脚本，`verify-packaged-asar.mjs` 改为 electron-builder 钩子）、`build/sparkle/sdk.json`（删除，Electron headers 的 SHA-256 迁入 kit 配置）、新增 `release-kit.config.json`；`README.md` / `README.en.md` / `README.zh-TW.md`、`THIRD_PARTY_NOTICES.md` 与 `book/` 下的计划、决策、总结、经验和工作流文档。
  - **不影响**：`native/sparkle/bridge.m` 与主进程的更新协调（`src/main/updates/`、`src/main/updates.ts`、`src/main/updateController.ts` 等）；Windows x64 的 `electron-updater` + NSIS 链路与 HTML 详情窗；Electron 版本（`39.8.10`）、appId、EdDSA 密钥对；macOS x64 / Intel（继续不发）；`.github/workflows/git-policy.yml` 与书册工具。不执行远程推送、合并或发布，这三步由维护者确认后进行。
  - **边界**：只发 macOS arm64 与 Windows x64，kit 从 1.2.0 起允许在 `targets` 里省略 `mac-x64`。原生桥源码留在本仓库，经 `sparkle.bridge` 交给 kit 编译；kit 自带的最小桥拿不到安装许可，不满足 [ADR-009](../docs/decisions/ADR-009-electron-sparkle-standard-ui.md)。kit 只作为 `devDependencies`，不进入 `app.asar`。Electron headers 仍由项目钉死 SHA-256，版本自动取已安装的 Electron。正式打包配置并入 `electron-builder.yml` 这一份；预览版路径随迁移移除。
- **需求**：
  1. `dev → main` 的 PR 合并后，由 kit 的可复用工作流完成版本门禁、macOS arm64 与 Windows x64 打包、Sparkle 嵌入与 ad-hoc 签名、appcast 签发、附件校验与原子发布；在 Actions 页面手动运行时走演练模式，不创建标签和 Release。
  2. 已安装的 1.0.4（macOS 用 Sparkle 2.9.6，Windows 用 electron-updater）不做任何迁移即可沿原更新源升级到迁移后的第一个版本。
  3. 主进程的安装许可与普通退出取消保护行为不变。
  4. `app.asar` 内容与此前正式包一致：`package.json`、`out/`、`resources/` 与生产依赖；`verify-packaged-asar.mjs` 在本地与 CI 中都继续执行。
  5. CI 正式构建里更新入口开关（`MSD_UPDATE_HEADER` / `MSD_UPDATE_SETTINGS`）保持开启。

## Phase 1 · 影响分析与风险

| 模块 | 影响文件 | 风险与处理 |
| --- | --- | --- |
| 发布目标 | kit 的 `release.yml`、`release-kit.config.json` | kit 1.1.2 把 macOS x64 定为必发，本项目只发 arm64。kit 1.2.0 增加 `targets`，这里声明 `["mac-arm64", "win-x64"]`；kit 必须先发布，本仓库才能引用 `^1.2.0`。 |
| 原生桥 | `native/sparkle/bridge.m` | 桥源码不动，编译方从 `build-sparkle.mjs` 换成 kit；Sparkle 框架随 kit 从 2.9.6 升到 2.10.1。多会话浏览器用同一份桥源码完成过 1.1.14 → 1.1.15 的真实升级。 |
| 旧版客户端兼容 | `appcast-arm64.xml`、`latest.yml` | 旧版客户端只读 Latest Release 上的这两份清单，安装包改名不影响下载地址的解析。真实升级在下一次正式发版后由维护者确认。 |
| 打包输入 | `electron-builder.yml` | 现有的 `files` 排除列表会多带入 README 等文件；改为与旧正式配置相同的正向列表，`app.asar` 内容保持一致。 |
| 行尾 | kit 工作流 | 旧工作流在检出前关闭 `core.autocrlf`；Windows runner 的 git 默认把 LF 改写成 CRLF。kit 1.2.0 在构建任务里统一关闭。 |
| 更新入口开关 | 调用方工作流 | `__UPDATE_POLICY__` 由构建期环境变量决定，不传即关闭；旧工作流显式传入 `MSD_UPDATE_HEADER=true` 与 `MSD_UPDATE_SETTINGS=true`。kit 无法给构建步骤注入环境变量，改由 `build-command` 的命令前缀传入，源码默认值不动。 |
| CI 下载源 | 调用方工作流 | 仓库 `.npmrc` 指向国内镜像，旧工作流在 CI 改回 npm 与 Electron 官方源。kit 只开放 `install-command`，环境变量同样写在命令前缀里。 |
| asar 校验 | `scripts/verify-packaged-asar.mjs` | 旧流程在打包命令之后单独执行；kit 的工作流没有打包后步骤。改为 `afterPack` 钩子，`erk build` 会自动串接，本地与 CI 都生效。 |

## Phase 2 · 设计

发布配置只留一处。旧脚本与 kit 能力的对应关系：

| 旧实现 | 新实现 |
| --- | --- |
| `scripts/electron-builder-release.cjs` | `electron-builder.yml`（`mac.identity: '-'`、`hardenedRuntime: false`、`dmg` + `zip`、`publish` 指向 GitHub 仓库），其余发布默认值由 `erk build` 补全 |
| `scripts/adhoc-sign-mac.cjs` | `mac.identity: '-'`，由 electron-builder 由内向外 ad-hoc 签名 |
| `scripts/prepare-mac-sparkle.cjs`、`build-sparkle.mjs`、`build/sparkle/sdk.json` | `release-kit.config.json` 的 `sparkle.bridge` 与 `sparkle.headers` |
| `scripts/sparkle-appcast.mjs` | `erk mac-artifacts` |
| `scripts/release-notes.cjs` | `releaseNotes.file: .github/release-notes/v<version>.md` |
| `scripts/update-assets.mjs`、`publish-update-release.mjs` | `erk collect` 与 `erk publish` |
| `release.yml` 的 `prepare` 任务 | `erk version` |
| `verify-packaged-asar.mjs` 命令行调用 | 同一脚本导出 `afterPack` 钩子，按 `context` 定位 `app.asar` |

接受的变化：

- 应用内的 Sparkle 框架从 2.9.6 变为 2.10.1，Sparkle 许可证从 `Contents/Resources/ThirdPartyLicenses/Sparkle-LICENSE.txt` 移到 `Contents/Resources/sparkle/LICENSE`。
- 主程序写入基于 appId 派生的稳定 `LC_UUID`（kit 默认行为），ad-hoc 签名的应用升级后更有机会保留 macOS 权限授权。
- Windows 安装包文件名从 `multi-session-device-<版本>-windows-x64-setup.exe` 变为 `multi-session-device-<版本>-win-x64-setup.exe`；校验和文件从 `SHA256SUMS` 变为 `SHA256SUMS.txt`。
- GitHub Release 标题从 `v<版本>` 变为 `多开模拟器 v<版本>`，正文在发布说明之后追加源码提交与安装包说明。
- 仓库变量 `ENABLE_STABLE_APP_UPDATES` 与预览版说明模板 `.github/release-notes.md` 不再使用。
- 本地 macOS 打包（`build:unpack`、`build:mac`）需要同时提供 `SPARKLE_PUBLIC_ED_KEY` 与 `SPARKLE_PRIVATE_KEY`；隔离测试包改用 kit 的试用构建（`ERK_KIT_CONFIG` 指向另一份配置）。

不变的部分：更新源地址、appId、EdDSA 密钥对、DMG 与 zip 的文件名、GitHub Release 的附件种类。

测试点：

1. 静态门禁：`npm run typecheck`、`npm run lint`、`npm test`、`npm run book:release-check`。
2. 本地真实 macOS arm64 打包（临时密钥）：`erk build --mac --arm64` 与 `erk mac-artifacts arm64`；核对 `codesign --verify --deep --strict`、`bridge.node` 为 arm64 且链接 `Sparkle.framework`、`Sparkle.framework` 与许可证就位、asar 校验通过、`hdiutil verify` 通过、appcast 能用同一公钥反向验签。
3. 汇总校验：两个产物目录交给 `erk collect`，并确认多出的 Intel 目录会被拒绝。
4. GitHub 演练：kit 1.2.0 发布、本分支推送后，用 `workflow_dispatch` 跑演练模式，确认只启动两个构建任务、`collect` 通过、不创建 Release。
5. 真实升级：下一次正式发版后，用已安装的 1.0.4 检查更新并升级。

## Todo List

- [x] Step 0—Phase 2：需求简报、影响分析与设计
- [x] Phase 3：迁移打包配置、依赖与工作流，删除自研脚本
- [x] Phase 4：静态门禁、本地真实打包与产物核验（macOS 部分）
- [x] Phase 5 & 6：代码审查（只记不改）与书册回写、索引刷新
- [x] 发布 kit 1.2.0，定稿 `package-lock.json`
- [x] 推送分支后跑 GitHub 演练（Windows 真实打包、正式密钥签发）
- [x] 维护者确认后：合入 `dev`、升版本号并合并 `dev → main` 的 PR（#13、#14）
- [x] 正式发版后：用已安装的 1.0.4 验证真实升级（维护者确认升级成功）

## 验收结果

- 静态门禁：`npm run typecheck`、`npm run lint`、`npm test` 通过（137 个测试文件、1,740 项通过，4 个硬件真机冒烟文件按基线跳过）。
- kit 1.2.0 已发布：105 项测试通过；PR 自测 11 个任务通过后合并，npm 发布带来源证明，`v1` 标签指向新版本。
- 本地真实 macOS arm64 打包（临时密钥对）：`erk build --mac --arm64` 与 `erk mac-artifacts arm64` 通过。Sparkle 2.10.1 与 Electron 39.8.10 headers 下载后通过 SHA-256 校验；`codesign --verify --deep --strict` 通过；`bridge.node` 为 arm64 并链接 Sparkle 2.10.1；asar 校验钩子通过；appcast 的 EdDSA 签名反向验证通过；`hdiutil verify` 通过。
- 与线上 1.0.4 正式包对比（本地包与 CI 包各比一次）：`app.asar` 的 6,880 个条目路径完全一致，除 `package.json` 外大小相同；`app.asar.unpacked/resources` 的 4 个文件哈希一致；应用包内的差异只在 Sparkle 框架内部（2.9.6 → 2.10.1）与许可证位置。
- 汇总校验：macOS 真实产物加合成的 Windows 产物交给 `erk collect` 通过（7 个附件）；产物目录多出一个 Intel 构建时被拒绝。
- GitHub 演练（2026-12-05，`workflow_dispatch`，提交 `88c606a`）：只启动 `构建 mac-arm64` 与 `构建 win-x64` 两个构建任务；macOS 上测试 137 个文件、1,740 项通过；两个平台的 asar 校验钩子都执行；`collect` 汇总 7 个附件并生成 `SHA256SUMS.txt`。下载产物核对：appcast 的签名用仓库变量里的正式公钥验证通过，包内 `SUPublicEDKey` 与正式公钥一致；Windows `latest.yml` 指向 `multi-session-device-1.0.4-win-x64-setup.exe`，大小与 SHA-512 和安装包一致。演练没有创建标签或 Release，v1.0.4 的附件与摘要不变。
- **正式发布**（2026-12-05）：第一次发布（提交 `445128a`，run 47487878977）在“发布”步骤失败——kit 1.2.0 的 `erk publish` 引用了未声明的 `targets`，在调用 GitHub 之前就报错，没有留下标签、草稿或 Release。kit 1.2.1 修正后（[kit PR #2](https://github.com/PZRvm/electron-release-kit/pull/2)），`dev` 升级依赖再合并一次（提交 `d0d2819`，run 47490185352），v1.0.5 发布成功并成为 Latest。
- **发布后从外部核对**：Latest 提供的 `appcast-arm64.xml` 与 `latest.yml` 都指向 1.0.5；按 appcast 的地址下载更新 ZIP，EdDSA 签名用仓库变量里的正式公钥验证通过，包内 `SUPublicEDKey` 与之一致；`SHA256SUMS.txt` 的 7 行与 GitHub 报告的附件摘要逐项一致。
- 真实升级：v1.0.5 发布后，维护者用已安装的 1.0.4 检查更新并完成升级（2026-12-05）。详见 [迁移总结](../notes/summary/2026-12/2026-12-05-electron-release-kit-migration.md)。
- Phase 5 审查记录一条待办：[releaseInputs.paths 范围过宽](../notes/issue/2026-12/2026-12-05-release-inputs-paths-too-broad.md)。
