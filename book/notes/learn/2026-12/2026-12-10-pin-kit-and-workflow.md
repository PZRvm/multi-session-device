---
description: 移动的 @v1 可以先于锁文件升级，老 CLI 会在新版工作流的能力检查处停止
tags: [release, electron-release-kit, github-actions]
---

# 发布工作流和 npm 锁文件用同一个 kit 版本

多开模拟器发布 1.0.8 时用的是 `@v1` 当时指向的工作流。该标签移到 1.6.2 后，锁文件还在 1.2.1。旧 CLI 在 `workflow-check` 里报告主版本匹配，但没有输出新工作流要求的 `erk-workflow-capabilities: ok`，所以工作流会在打包前停止。

更新 kit 时一起改 `package.json`、锁文件和工作流的 `uses:`。要本地复查此类问题，按工作流设置 `ERK_WORKFLOW_MAJOR` 和 `ERK_WORKFLOW_REQUIRES` 调用已安装的 `workflow-check`，还要检查确认行。随后从升级分支手动运行发布演练。这样能验证实际调用到的版本，并保留公开版本作为对照。

[发布链决策](../../../docs/decisions/ADR-010-release-pipeline-electron-release-kit.md)
