---
description: 给 electron-release-kit 的可复用工作流传构建期开关与环境变量的做法，以及 GitHub Actions 任务级 if 不能引用 matrix 的限制
tags: [electron-release-kit, github-actions, matrix, bash, powershell, afterPack]
---

# 可复用工作流里的命令用 bash 写，构建期开关放在命令前缀里

- **Scenario**：项目用 electron-release-kit 的 `release.yml`，但需要在 CI 打开编译期开关（如 `MSD_UPDATE_HEADER`）、让 CI 用官方下载源，或只在 macOS 上跑测试。
- **Why**：可复用工作流只开放 `install-command` / `lint-command` / `build-command` 三个字符串，没有给步骤注入环境变量的入口。GitHub Actions 在 Windows runner 上默认用 PowerShell 执行 `run`，`VAR=value cmd` 与 `[ … ]` 在那里都不成立；electron-release-kit 1.2.0 起把所有步骤统一到 bash，三种命令在三个平台上是同一种语法。
- **How to apply**：
  1. 构建期开关不改源码默认值，写成 `build-command: 'MSD_UPDATE_HEADER=true npm run build'`。
  2. 需要“打包之后再校验”的步骤，做成 electron-builder 的 `afterPack` 钩子，`erk build` 会自动串接。挂在 npm 脚本末尾的校验在工具包的工作流里不会执行。
  3. 想按配置跳过矩阵里的某一项，不能写任务级 `if: matrix.xxx`：任务级 `if` 没有 `matrix` 上下文，actionlint 会报错。做法是让上游任务输出每个目标的开关，再用 `fromJSON` 生成动态矩阵。
