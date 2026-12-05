---
description: 修复分支评审发现的九项问题与「切换语言后窗口标题不更新」——改字典用词、补守卫与繁体内容的测试、统一 dev 页面地址算法、给菜单安装和语言监听加隔离、让窗口标题跟随语言
status: completed
---

# 分支评审修复

分级 **M**。修复 [分支评审记录](../notes/issue/2026-12/2026-12-05-branch-review.md) 的 2 项 P2、7 项 P3，加上评审期间记下的 [窗口标题不随语言更新](../notes/issue/2026-12/2026-12-05-open-window-titles-keep-old-locale.md) 和 [菜单栏评审记录](../notes/issue/2026-12/2026-12-05-menu-bar-i18n-review.md) 里的重复代码。改动集中在「原生界面跟随语言」这一处功能面和它的测试；不动 IPC 契约、守卫逻辑与落盘格式。

## Step 0 · 需求简报

- **背景**：分支 `fix/release-inputs-and-menu-i18n` 的评审给出 9 项发现。其中两项 P2：菜单字典的「拷贝 / 拷貝」「還原」与应用既有用词不一致；更新接口的页面守卫被放宽后全仓 1775 项测试照样通过。另有窗口标题停在旧语言的既有缺陷——菜单栏本地化之后，「窗口」菜单里混出两种语言。
- **范围**：
  - **影响**：`src/shared/i18n/menu.ts` 与 `src/shared/__tests__/i18n.test.ts`（另有既有字典里 7 处繁体「占用」改为「佔用」）；`src/main/locale/index.ts` 与测试；`src/main/menu/` 的模板与测试；`src/main/index.ts` 的启动顺序；新增 `src/main/rendererUrl.ts`（dev 页面地址）和 `src/main/window/localeTitle.ts`（标题跟随语言），接入八个窗口加载点与七个窗口（含向导窗、无线连接窗）；新增 `src/main/updates/__tests__/` 的守卫单测；`release-kit.config.json`（S 级，单独提交）。
  - **不影响**：`isTrustedUpdatePage` 的判定逻辑；IPC 通道与载荷；打包态与 preview 的页面加载路径；`locale.json` 格式；菜单项的集合、顺序、快捷键；录屏处理页（隐藏窗口，标题不展示）。
  - **边界**：dev 页面地址只在 `ELECTRON_RENDERER_URL` 已设置的分支使用；标题跟随只管原生标题，页面内标题由渲染进程负责；Linux 不是发布目标，只把退出项的文案对齐 Electron 默认；繁体内容检查是字符级的，管不了「最小化」这类繁简同形的术语差异。
- **需求**：
  1. 菜单「编辑」里的复制、撤销与界面其他地方同名。
  2. 守卫被放宽时测试会红。
  3. 繁体字典里混进简体字时测试会红。
  4. dev 下窗口加载的页面地址与守卫认可的是同一个算法。
  5. 菜单装不上时窗口照建；某个语言变更监听器出错时，广播与落盘照常。
  6. 切换语言后，已打开窗口的原生标题立即更新。

## Phase 1 · 影响分析与风险

| 证据 | 事实 |
| --- | --- |
| 既有字典 | 「复制 / 複製」出现在主窗、截图编辑器等多处；截图编辑器繁体的撤销是「撤銷」；「還原」在应用里指恢复快照 |
| 变异检查 | 放宽守卫、繁体换简体两个变异在全量测试下存活；安装器无视 `app.isPackaged`、`process.arch` 两个变异在安装器测试下存活 |
| 八个加载点 | 都用模板串拼接 dev 地址；守卫用 `new URL(page, dev)`；electron-vite 写入的值不带尾斜杠、不带路径，所以目前一致 |
| `src/main/index.ts` | 菜单安装先于建窗，中间没有 try/catch |
| `locale:set` 处理器 | 内存态 → 通知监听器 → 广播 → 落盘，监听器裸调用 |
| 六个窗口 | 标题在建窗时用 `msg(...)` 取一次，都拦截了 `page-title-updated` |

| 风险 | 处理 |
| --- | --- |
| 改八个加载点引入 dev 回归 | 只换 dev 分支里的地址表达式；各窗口测试里对 `loadURL` 实参的断言保持不变 |
| 标题监听器泄漏 | 窗口 `closed` 时解绑；测试覆盖解绑 |
| 字符检查误伤既有繁体文案 | 简体字清单先对全部既有字典跑一遍，有命中就逐条看是清单误列还是既有文案有问题 |
| Linux 退出键只在 linux 使用 | 模板测试按平台分别校验键集合 |

## Phase 2 · 设计

- **字典**：zh-CN `copy: '复制'`；zh-TW `copy: '複製'`、`undo: '撤銷'`。新增 `quitSimple`（退出 / 結束 / Quit）给 linux 的 File 菜单，win32 仍用 `exit`，en-US 由此在三个平台都与 Electron 默认逐字相同。
- **繁体内容检查**：`i18n.test.ts` 增一条用例，对全部字典域的 zh-TW 文案（含嵌套组）检查不含简体字。清单由系统的简→繁转换对 U+4E00–U+9FFF 逐字扫描得出（转换后会变的 2550 个字），存在 `src/shared/__tests__/fixtures/simplified-chars.txt`。
- **dev 页面地址**：新增 `rendererDevUrl(page)`，返回 `new URL(page, ELECTRON_RENDERER_URL).href`，与守卫同式。八个加载点的 dev 分支改用它。守卫不动；守卫的测试里加一条契约用例，断言它接受 `rendererDevUrl` 产出的主窗与设置窗地址。
- **守卫单测**：`src/main/updates/__tests__/details.test.ts` 表驱动覆盖 dev 与文件两种形态的正例与反例（根路径、多斜杠、查询串、哈希、子目录、异源、主机名伪装、端口不符、其他页面、`about:blank`、空串）。
- **启动隔离**：`installApplicationMenu` 外包 try/catch，出错打 `console.error('[menu]', …)` 后照常建窗。
- **监听器隔离**：`notifyLocaleChange` 逐个 try/catch，出错打 `console.error('[locale]', …)`，后面的监听器、广播、落盘照常。
- **标题跟随**：新增 `followLocaleTitle(window, key)`——登记 `onLocaleChange`，回调里 `window.setTitle(msg(key))`，窗口 `closed` 时解绑。主窗、设置窗、日志窗、对账窗、截图编辑窗在建窗后调用。实现中发现向导窗与无线连接窗没有拦截 `page-title-updated`，页面写死的简体标题会盖掉原生标题：两扇窗补上拦截并接入，向导窗按上下文取创建或编辑的文案（这同时处置了 12-02 的向导标题记录）。
- **模板去重**：`windowMenu` 两个分支的公共两项只写一遍，尾部按平台分叉。
- **发布输入**（S 级，单独提交）：`releaseInputs.paths` 补 `tsconfig.json`、`tsconfig.node.json`、`tsconfig.web.json`，`licenses` 细化为 `licenses/multi-session-browser-MIT.txt`。

权限与通知：不新增权限、IPC 通道或系统通知。

## Build order

1. 字典与字典测试。
2. 模板与模板测试（`quitSimple`、`windowMenu` 去重、点击 mock 每个用例新建）。
3. locale 域：监听器隔离，补「监听器抛错」「恢复不触发监听器」两条用例。
4. `rendererDevUrl`、守卫单测与契约用例，八个加载点接入。
5. `followLocaleTitle` 与六个窗口，补用例，调整两处 locale mock。
6. 启动隔离；安装器补非打包态与 x64 用例。
7. 发布输入清单（单独提交）。
8. 每步跑相关测试与 typecheck；最后跑 `npm run typecheck`、`npm run lint`、`npx prettier --check src`、`npm test`，对守卫、繁体内容、安装器映射重做变异检查，用真实 Electron 复核菜单与标题。

## Test plan

- 字典：三语键齐；全部字典域的 zh-TW 文案不含简体字；`quitSimple` 只在 linux 使用。
- 模板：三个平台的 role 序列不变；linux 的退出项取 `quitSimple`，win32 取 `exit`；点击 mock 互不干扰。
- locale：抛错的监听器不影响其他监听器、广播、落盘；`restoreLocale` 不触发监听器。
- 守卫：dev 与文件两种形态的正例、反例；接受 `rendererDevUrl` 的产出。
- `rendererDevUrl`：环境变量带不带尾斜杠都得到规范地址。
- 标题跟随：切换语言后 `setTitle` 收到新语言的标题；窗口关闭后不再更新；已销毁的窗口不被触碰。
- 安装器：非打包态、非 arm64 时没有「设置…」「检查更新」。

## Done criteria

- `npm run typecheck`、`npm run lint`、`npm test`、`npx prettier --check src` 通过。
- 变异复查：放宽守卫、繁体换简体、安装器无视打包态或架构，都会变红。
- 真实 Electron：打包态模板的菜单与点击正常；切换语言后已打开窗口的标题更新。
- 评审记录与窗口标题记录写上处置；summary、learn 回写；`npm run book:index` 通过。

## 验收结果

- 静态门禁：typecheck、lint、prettier 通过；全量 142 个测试文件、1826 项通过（新增 3 个文件、51 项），4 个硬件真机冒烟文件按基线跳过。
- 变异复查 17 个全部变红：上轮存活的 5 个（放宽守卫、繁体换简体、安装器无视打包态、安装器无视架构、boot 恢复触发监听器）都被新用例拦住；新增的标题跟随、dev 地址、监听器隔离、Linux 退出键各有变异被拦住。把「复制」改回「拷贝」起初仍全绿，补了「菜单与截图编辑器同动作同名」的用例后变红。
- 真实构建产物（独立身份启动）：打开主窗、设置窗、向导窗、无线连接窗后切换语言，四扇窗的原生标题在 zh-CN、en-US、zh-TW 下全部同步更新；辅助功能接口读到的「编辑」菜单是「复制 / 撤销」与「複製 / 撤銷」。
- dev 场景（主窗从 dev server 加载）：主窗与设置窗经 `rendererDevUrl` 加载到规范地址，设置窗能读取更新状态，没有 handler 报错。
- 发布输入清单（S 级）：14 项路径全部存在；历史提交里的 tsconfig 文件现在会命中，新增 `BoCode-MIT.txt` 的提交不再命中，只改书册工具的提交仍不命中。
- 修复批次自身的评审没有发现需要记录的问题。
