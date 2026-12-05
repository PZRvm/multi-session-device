---
description: 发布演练只覆盖到校验和为止，发布命令本身要有不依赖真实发布的测试；kit 1.2.0 的 erk publish 因此带着错误被发了出去
tags: [electron-release-kit, dry-run, publish, regression-test, release-failure]
---

# 演练覆盖不到发布命令，发布路径要有带注入的测试

- **Scenario**：给 electron-release-kit 这类“最后一步才对外产生效果”的工具改发布逻辑。
- **Why**：演练模式只执行到 `collect` 和校验和，`erk publish` 只在真正发版时运行。kit 1.2.0 给 publish 加 `targets` 时漏了一处解构，单测和演练都是绿的，错误直到多开模拟器发 v1.0.5 才暴露（run 47487878977）。报错发生在调用 GitHub 之前，所以没有留下标签或草稿。
- **How to apply**：
  1. 发布命令接收可注入的发布函数；测试在临时项目里执行到调用前一步并截获入参，见 kit 的 `test/flow-release.test.mjs`。
  2. 演练与正式发布共用“发布前的准备”（kit 1.2.1 起的 `preparePublish`），让演练尽量多走一段。
  3. 给共享工具发新版之后，先拿一个真实项目的发版验证；演练通过不等于能发布。
