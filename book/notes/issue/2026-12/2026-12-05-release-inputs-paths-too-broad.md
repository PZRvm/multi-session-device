---
description: release-kit.config.json 的 releaseInputs.paths 把整个 scripts 目录和 LICENSE 算作打包输入，纯书册工具的改动也会触发“版本已被使用”的报错
status: resolved
---

# releaseInputs.paths 把整个 scripts 目录算作打包输入

- **Observed**：2026-12-05 迁移到 electron-release-kit 时，`release-kit.config.json` 的 `releaseInputs.paths` 里写了 `scripts` 与 `LICENSE`。Phase 5 审查发现 `scripts/` 下只有 `verify-packaged-asar.mjs` 参与打包，`gen-book-index.mjs`、`check-book-clean.mjs`、`check-commit-message.mjs`、`check-emulator-config.mjs` 是书册与配置工具；`LICENSE` 不在 `app.asar` 里。反过来，随安装包分发的 `licenses/` 目录不在列表里。版本号在迁移提交里没有变化，所以问题还没有在线上出现。
- **Reproduction**：某个版本已经发布后，再合并一个只改了 `scripts/gen-book-index.mjs`、没有升版本号的 `dev → main` PR。`erk version` 报“v<版本> 已被使用且应用或打包文件发生变化”，发布工作流失败；迁移前的流程在这种情况下直接跳过。
- **Suggested direction**：把 `paths` 收窄到真正的打包输入：`src`、`resources`、`native`、`build`、`licenses`、`electron-builder.yml`、`electron.vite.config.ts`、`package.json`、`package-lock.json`、`release-kit.config.json`、`scripts/verify-packaged-asar.mjs`。只改一行配置，可以随下一次升版本的提交一起处理。

- **处置**（2026-12-05）：`paths` 已改为上面列出的 11 项，去掉了 `scripts` 与 `LICENSE`，补上 `licenses` 与 `scripts/verify-packaged-asar.mjs`。本机安装的 1.0.5 里，`app.asar` 顶层只有 `node_modules`、`out`、`package.json`、`resources`，`Resources/licenses/` 有 5 个文件，与清单一致。用提交 `8243138`（只改了 `scripts/gen-book-index.mjs`）对比新旧清单：旧清单列出该文件，新清单为空；迁移提交 `4b1dfef` 改动的 6 个打包文件新清单仍然全部列出。
