---
description: 分支 fix/release-inputs-and-menu-i18n 三个提交的评审——无 P1；两项 P2（菜单字典与既有用词不一致、更新接口的页面守卫被放宽也没有测试能发现），七项 P3，附 20 个变异的存活情况与两轮评审的异同
status: resolved
---

# 分支 fix/release-inputs-and-menu-i18n — 评审记录

**无 P1 · 2 项 P2 · 7 项 P3 · 评审对象 `035595e`、`ed40eac`、`aeba347`（分支 HEAD）**

覆盖分支上的三个提交：收窄发布输入、菜单栏跟随界面语言、dev 下主窗按 `index.html` 加载。两轮评审：一轮对照十一项检查并做了 20 个变异（每个改坏一处逻辑、跑测试、再恢复），另一轮是不看前一轮结论的独立只读评审。作者在实现期间的自评见 [菜单栏评审记录](2026-12-05-menu-bar-i18n-review.md)，那里已有的四条（窗口菜单两分支重复、解绑函数生产未用、Windows 未实测、独立身份退出后进程留存）这里不重复，独立评审复核后都成立。

## P2

- **菜单字典与既有字典用词不一致**。[menu.ts](../../../../src/shared/i18n/menu.ts) 的「编辑」菜单按 macOS 系统菜单的词写成「拷贝 / 拷貝」和「還原」。仓库既有字典里同一个动作一直是「复制 / 複製」（`copySerial`、`copyFailed`、截图编辑器的 `copy`），撤销一直是「撤销 / 撤銷」（截图编辑器 `undo`）。繁体界面下，截图编辑窗的工具栏写「撤銷」，同一扇窗的「编辑」菜单写「還原」；「還原」在本应用里另有所指（「Quick 還原上次快照」）。简体的「复制 / 拷贝」同理。建议改回既有用词：zh-CN `copy: '复制'`，zh-TW `copy: '複製'`、`undo: '撤銷'`；其余没有既有对应词的项（貼上、剪下、顯示方式、縮到最小等）保持系统用词。两轮的分歧：独立评审用本机 AppKit 字符串表核对了字典，确认这些确实是 macOS 系统菜单的词，认为属于实现时声明过的取舍、不必改；它只对照了「拷貝」，没有看「還原」。合并时保留为 P2，由维护者定。
- **更新接口的页面守卫被放宽，没有任何测试能发现**。`isTrustedUpdatePage` 是 `updates:*` 全部通道的调用方校验，属于 IPC 调用方授权。变异检查把它放宽成「只看路径后缀」（任何来源的 `…/index.html` 都放行），全仓 1775 项测试全部通过。原因：既有测试把它整个 mock 掉，`src/main/updates/` 下没有测试目录，`aeba347` 只补了「主窗地址应被接受」这一条正向用例。这是改动之前就有的缺口。建议补该函数的直接单测：dev 与文件两种加载方式下的正例，加上异源同名页面、同源根路径、带查询串、环境变量带尾斜杠这几类反例。两轮的分歧：独立评审同样指出没有直接单测，定 P3；全量变异的结果出来后合并定 P2。

## P3

- **菜单安装先于建窗，且没有兜底**。[src/main/index.ts](../../../../src/main/index.ts#L130) 先调 `installApplicationMenu`，再 `createMainWindow()`，两步之间没有 try/catch。菜单安装一旦抛错，应用启动后没有窗口；改动前先建窗，菜单出错最多少两项。目前没有已知的触发条件（模板是静态数据，role 全部有类型约束，macOS 下真实 Electron 验过），失败模式却从「菜单少项」变成了「没有窗口」。调回先建窗，或给安装加 try/catch 并打日志。
- **监听器抛错会中断广播与落盘**。[locale/index.ts](../../../../src/main/locale/index.ts#L61) 的 `locale:set` 顺序是内存态 → `notifyLocaleChange()` → 广播 → 落盘。主进程监听器（现在只有菜单）一旦抛错，后两步都跳过：主进程内存里的语言已经变了，各窗界面没变，也没有落盘。触发条件同上一条，下一次合法的 `locale:set` 会自愈。给每个监听器单独 try/catch，或把通知排到广播之后。
- **dev 页面地址是两套算法**。八个窗口都用模板串拼接（[window/index.ts](../../../../src/main/window/index.ts#L72) 的 `${ELECTRON_RENDERER_URL}/index.html`），更新域的守卫用 `new URL(page, dev)` 解析（[details.ts](../../../../src/main/updates/details.ts#L9)）。环境变量带尾斜杠时两边差一个斜杠，带路径时 `new URL` 会替换末段，八个窗口会一起被守卫拒掉。electron-vite 现在写的是不带尾斜杠、不带路径的值，所以 `aeba347` 的修复成立，这只是潜在问题。抽一个共用函数，或两边都用 `new URL`。
- **发布输入清单不含 tsconfig**。`releaseInputs.paths` 收窄后没有 `tsconfig.node.json`、`tsconfig.web.json`。构建转换会读取里面的 `compilerOptions`（`useDefineForClassFields` 的缺省值取决于 `target`），只改 tsconfig 不升版本号时版本门禁不会拦。影响很小：这种改动只会让发布被跳过，不会发出错的包。
- **`licenses` 按整个目录列入，略宽**。[release-kit.config.json](../../../../release-kit.config.json#L12) 收录了 `licenses` 目录，但 `electron-builder.yml` 只随包分发 `licenses/multi-session-browser-MIT.txt`；同目录的 `BoCode-MIT.txt` 只被 `THIRD_PARTY_NOTICES.md` 引用，不参与打包。改它也会触发「版本已被使用」，和这次修掉的 `scripts` 是同一类问题。可以细化到单个文件；以后新增随包分发的许可证时 `electron-builder.yml` 一定会跟着改，门禁不会漏。其余 10 项逐项对照过，都是真实的打包输入。
- **非 macOS 的退出项不分平台，文档里说得过满**。Electron 默认在 win32 用 `Exit`、linux 用 `Quit`，[template.ts](../../../../src/main/menu/template.ts#L107) 两个平台都取字典的 `exit`。Linux 不是发布目标，界面上的影响为零；但字典注释、总结和提交说明里写的「英文与 Electron 默认标签逐字相同」因此只对两个发布目标成立。把这句限定到发布目标即可。
- **字典测试不校验繁体内容**。把 zh-TW 字典里的一个键换成简体文案（`minimize: '縮到最小'` → `'最小化'`），全仓 1775 项测试全部通过。现有检查只有三语键齐、非空、占位符一致，[i18n.test.ts](../../../../src/shared/__tests__/i18n.test.ts) 对所有字典域都是如此，不是菜单域新带来的。建议加一条「zh-TW 文案不含常用简体字」的检查。

## 测试质量备注

20 个变异里 15 个变红，5 个存活：

| 存活的变异 | 含义 |
| --- | --- |
| 放宽 `isTrustedUpdatePage` | 见 P2，全量测试全绿 |
| zh-TW 字典换成简体文案 | 见 P3，全量测试全绿 |
| 安装器无视 `app.isPackaged`，恒按打包态 | 安装器的测试把它固定成 true，没有非打包态的用例 |
| 安装器无视 `process.arch`，恒按 arm64 | 同上，没有 x64 的用例 |
| `restoreLocale` 也触发监听器 | 「boot 恢复不触发」只写在注释里，没有用例；无害 |

被拦住的包括：快捷键写坏、漏掉一个默认项、门控条件改错、文案取错键、role 项被写上快捷键、点击接到错误的动作、通知顺序调换、解绑失效、主窗退回根路径。

- [template.test.ts](../../../../src/main/menu/__tests__/template.test.ts#L47) 的 `actions` 是模块级的 `vi.fn()`，用例之间不清零。「条件全满足」那条断言各触发一次，依赖的事实是全文件只有它会点击。
- `src/main/index.ts` 的启动顺序没有测试覆盖（它有模块级副作用，仓库一贯不单测）。
- 新增用例没有恒真断言，没有削弱既有断言；平台、环境变量、监听器的清理都完整。

## 十一项检查

| 检查 | 结论 |
| --- | --- |
| 重复代码 | 有发现：窗口菜单两个分支重复，作者已记录 |
| 授权与权限 | 守卫逻辑没有洞；缺测试见 P2。三个提交没有新增 IPC 或权限 |
| 竞态 | 通过；监听器抛错的一致性问题见 P3 |
| 事务边界 | 通过：tmp + rename 原子写，失败降级与注释一致 |
| 漏通知 | 通过：广播保留、顺序有用例；窗口标题不随语言更新已另有 issue |
| 漏边界 | dev 地址的尾斜杠、带路径形态没有用例（P3）；Windows、Linux 未实测（已记录） |
| 新增复杂度 | 通过：新模块小，模板是不依赖 electron 运行时的纯函数 |
| 没有需求对应的代码 | 通过：解绑函数生产未用已记录；去掉开发态帮助链接是实现时声明的取舍 |
| 体验接缝 | 通过：混合语言边界、安装名与界面应用名的差异都已记录 |
| 超出范围的改动 | 通过：三个提交各自与声明一致；书册文档属于 M 级回写 |
| 分级偏低 | 通过：S / M / S 成立。`aeba347` 改的是主窗加载地址，守卫逻辑没动，不落入 always-L 清单 |

## 处置（2026-12-05）

九项全部处理，见[修复总结](../../summary/2026-12/2026-12-05-branch-review-fixes.md)与[修复计划](../../../plans/2026-12-05-branch-review-fixes.md)。

- P2 菜单用词：zh-CN 的 `copy` 改回「复制」，zh-TW 的 `copy` 改「複製」、`undo` 改「撤銷」；新增用例把菜单与截图编辑器的同动作绑在一起。
- P2 守卫缺测试：新增 `src/main/updates/__tests__/details.test.ts`，dev 与文件两种形态的正例加 19 条反例。守卫的判定逻辑没有动。变异复查里放宽守卫的三种改法都会变红。
- P3 菜单安装先于建窗：安装包进 try/catch，出错打日志后照常建窗。
- P3 监听器抛错：逐个 try/catch，广播与落盘不再被连累，有用例。
- P3 dev 地址两套算法：新增 `rendererDevUrl`，八个加载点与守卫用同一个式子；守卫测试里有契约用例。
- P3 发布输入不含 tsconfig：清单补 `tsconfig.json`、`tsconfig.node.json`、`tsconfig.web.json`（提交 `fe5117e`）。
- P3 `licenses` 目录略宽：细化为 `licenses/multi-session-browser-MIT.txt`（同上）。
- P3 非 macOS 退出项：补 `quitSimple` 给 linux，en-US 在三个平台都与 Electron 默认逐字相同，文档里那句不再过满。
- P3 字典测试不校验繁体：新增字符级检查，清单由系统的简→繁转换推导；既有字典里 7 处繁体「占用」改成「佔用」。
- 测试质量备注里的三处（点击 mock 共享、安装器无视打包态与架构、boot 恢复触发监听器）都补了用例。
