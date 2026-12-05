import type { MenuItemConstructorOptions } from 'electron'
import { format, MAIN_COPY, MENU_COPY, UPDATE_COPY } from '@shared/i18n'
import type { SettingsLocale } from '@shared/i18n'

/** 菜单项触发的动作，由装配层注入 */
export interface MenuActions {
  openSettings: () => void
  checkForUpdates: () => void
}

export interface MenuTemplateInput {
  locale: SettingsLocale
  platform: NodeJS.Platform
  arch: string
  /** app.isPackaged */
  packaged: boolean
  /** 更新入口策略任一开启（updatePolicy.showHeaderEntry || showSettingsEntry） */
  updateEntries: boolean
  actions: MenuActions
}

const SEPARATOR: MenuItemConstructorOptions = { type: 'separator' }

/** 应用菜单模板：结构照搬 Electron 默认菜单（v39.8.10 的 lib/browser/default-menu.ts 与
 *  lib/browser/api/menu-item-roles.ts），每个 role 项只补 label——默认标签是源码写死的英文，
 *  不随系统语言也不随界面语言。role 项不写 accelerator，沿用 Electron 的默认快捷键。
 *  本函数不碰 electron 运行时，输入相同输出就相同 */
export function buildMenuTemplate(input: MenuTemplateInput): MenuItemConstructorOptions[] {
  const { locale, platform, arch, packaged, updateEntries, actions } = input
  const copy = MENU_COPY[locale]
  const name = MAIN_COPY[locale].appName
  const isMac = platform === 'darwin'

  // 「设置…」「检查更新」的出现条件与位置沿迁移前的插入逻辑：darwin arm64 打包态且更新入口策略开启
  const appEntries: MenuItemConstructorOptions[] = []
  if (isMac && arch === 'arm64' && packaged && updateEntries) {
    appEntries.push(
      {
        label: `${MAIN_COPY[locale].settings}…`,
        accelerator: 'Command+,',
        click: () => actions.openSettings()
      },
      { label: UPDATE_COPY[locale].check, click: () => actions.checkForUpdates() }
    )
  }

  const appMenu: MenuItemConstructorOptions[] = [
    { role: 'about', label: format(copy.about, { name }) },
    ...appEntries,
    SEPARATOR,
    { role: 'services', label: copy.services },
    SEPARATOR,
    { role: 'hide', label: format(copy.hide, { name }) },
    { role: 'hideOthers', label: copy.hideOthers },
    { role: 'unhide', label: copy.showAll },
    SEPARATOR,
    { role: 'quit', label: format(copy.quit, { name }) }
  ]

  // Edit：三种剪切板之后 macOS 多出「粘贴并匹配样式」与替换、朗读子菜单，尾部按平台分叉
  const macEditTail: MenuItemConstructorOptions[] = [
    { role: 'pasteAndMatchStyle', label: copy.pasteAndMatchStyle },
    { role: 'delete', label: copy.delete },
    { role: 'selectAll', label: copy.selectAll },
    SEPARATOR,
    {
      label: copy.substitutions,
      submenu: [
        { role: 'showSubstitutions', label: copy.showSubstitutions },
        SEPARATOR,
        { role: 'toggleSmartQuotes', label: copy.smartQuotes },
        { role: 'toggleSmartDashes', label: copy.smartDashes },
        { role: 'toggleTextReplacement', label: copy.textReplacement }
      ]
    },
    {
      label: copy.speech,
      submenu: [
        { role: 'startSpeaking', label: copy.startSpeaking },
        { role: 'stopSpeaking', label: copy.stopSpeaking }
      ]
    }
  ]
  const otherEditTail: MenuItemConstructorOptions[] = [
    { role: 'delete', label: copy.delete },
    SEPARATOR,
    { role: 'selectAll', label: copy.selectAll }
  ]
  const editMenu: MenuItemConstructorOptions[] = [
    { role: 'undo', label: copy.undo },
    { role: 'redo', label: copy.redo },
    SEPARATOR,
    { role: 'cut', label: copy.cut },
    { role: 'copy', label: copy.copy },
    { role: 'paste', label: copy.paste },
    ...(isMac ? macEditTail : otherEditTail)
  ]

  // Window：两个平台的头两项相同；macOS 接分隔线和「前置全部窗口」，其余平台以「关闭」结尾
  const macWindowTail: MenuItemConstructorOptions[] = [
    SEPARATOR,
    { role: 'front', label: copy.bringAllToFront }
  ]
  const otherWindowTail: MenuItemConstructorOptions[] = [{ role: 'close', label: copy.close }]

  const template: MenuItemConstructorOptions[] = []
  if (isMac) template.push({ role: 'appMenu', submenu: appMenu })
  template.push(
    {
      role: 'fileMenu',
      label: copy.file,
      // 非 macOS 的 File 里只有退出：win32 是 Exit，linux 是 Quit（沿 Electron 默认）
      submenu: isMac
        ? [{ role: 'close', label: copy.closeWindow }]
        : [{ role: 'quit', label: platform === 'win32' ? copy.exit : copy.quitSimple }]
    },
    { role: 'editMenu', label: copy.edit, submenu: editMenu },
    {
      role: 'viewMenu',
      label: copy.view,
      submenu: [
        { role: 'reload', label: copy.reload },
        { role: 'forceReload', label: copy.forceReload },
        { role: 'toggleDevTools', label: copy.toggleDevTools },
        SEPARATOR,
        { role: 'resetZoom', label: copy.actualSize },
        { role: 'zoomIn', label: copy.zoomIn },
        { role: 'zoomOut', label: copy.zoomOut },
        SEPARATOR,
        { role: 'togglefullscreen', label: copy.toggleFullScreen }
      ]
    },
    {
      role: 'windowMenu',
      label: copy.window,
      submenu: [
        { role: 'minimize', label: copy.minimize },
        { role: 'zoom', label: copy.zoom },
        ...(isMac ? macWindowTail : otherWindowTail)
      ]
    },
    { role: 'help', label: copy.help, submenu: [] }
  )
  return template
}
