// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import type { MenuItemConstructorOptions } from 'electron'
import { MAIN_COPY, MENU_COPY, SETTINGS_LOCALES, UPDATE_COPY, format } from '@shared/i18n'
import { buildMenuTemplate, type MenuTemplateInput } from '../template'

interface FlatItem {
  type?: string
  role?: string
  label?: string
  accelerator?: string
  click?: () => void
  submenu?: FlatItem[]
}

const flatten = (items: MenuItemConstructorOptions[]): FlatItem[] =>
  items.map((item) => {
    const source = item as unknown as FlatItem
    return {
      type: source.type,
      role: source.role?.toLowerCase(),
      label: source.label,
      accelerator: source.accelerator,
      click: source.click as (() => void) | undefined,
      submenu: source.submenu ? flatten(source.submenu as MenuItemConstructorOptions[]) : undefined
    }
  })

/** 结构签名：role（小写）、分隔线 `-`、无 role 的分组 `GROUP[…]`、无 role 的普通项 `ITEM` */
const signature = (items: FlatItem[]): string =>
  items
    .map((item) => {
      if (item.type === 'separator') return '-'
      if (item.role) return item.role + (item.submenu ? `[${signature(item.submenu)}]` : '')
      return `${item.submenu ? 'GROUP' : 'ITEM'}${item.submenu ? `[${signature(item.submenu)}]` : ''}`
    })
    .join('|')

const labelsOf = (items: FlatItem[], into: string[] = []): string[] => {
  for (const item of items) {
    if (item.label !== undefined) into.push(item.label)
    if (item.submenu) labelsOf(item.submenu, into)
  }
  return into
}

const noop = { openSettings: (): void => {}, checkForUpdates: (): void => {} }
const build = (overrides: Partial<MenuTemplateInput> = {}): MenuItemConstructorOptions[] =>
  buildMenuTemplate({
    locale: 'zh-CN',
    platform: 'darwin',
    arch: 'arm64',
    packaged: true,
    updateEntries: true,
    actions: noop,
    ...overrides
  })

// Electron 39.8.10 默认菜单的结构，抄自 lib/browser/default-menu.ts 与 lib/browser/api/menu-item-roles.ts
const MAC_VIEW =
  'viewmenu[reload|forcereload|toggledevtools|-|resetzoom|zoomin|zoomout|-|togglefullscreen]'
const MAC_SIGNATURE = [
  'appmenu[about|-|services|-|hide|hideothers|unhide|-|quit]',
  'filemenu[close]',
  'editmenu[undo|redo|-|cut|copy|paste|pasteandmatchstyle|delete|selectall|-|GROUP[showsubstitutions|-|togglesmartquotes|togglesmartdashes|toggletextreplacement]|GROUP[startspeaking|stopspeaking]]',
  MAC_VIEW,
  'windowmenu[minimize|zoom|-|front]',
  'help[]'
].join('|')
const OTHER_SIGNATURE = [
  'filemenu[quit]',
  'editmenu[undo|redo|-|cut|copy|paste|delete|-|selectall]',
  MAC_VIEW,
  'windowmenu[minimize|zoom|close]',
  'help[]'
].join('|')

/** 只在 macOS 出现的键；其余键在所有平台都会用到 */
const MAC_ONLY_KEYS = [
  'about',
  'services',
  'hide',
  'hideOthers',
  'showAll',
  'quit',
  'closeWindow',
  'pasteAndMatchStyle',
  'substitutions',
  'showSubstitutions',
  'smartQuotes',
  'smartDashes',
  'textReplacement',
  'speech',
  'startSpeaking',
  'stopSpeaking',
  'bringAllToFront'
] as const

/** 非 macOS 共有的键：Window 里的关闭 */
const OTHER_ONLY_KEYS = ['close']
/** 只在 win32 出现：File 里的 Exit */
const WIN_ONLY_KEYS = ['exit']
/** 只在 linux 出现：File 里的 Quit */
const LINUX_ONLY_KEYS = ['quitSimple']

const expectedLabels = (locale: (typeof SETTINGS_LOCALES)[number], platform: string): string[] => {
  const copy = MENU_COPY[locale]
  const name = MAIN_COPY[locale].appName
  const skipped =
    platform === 'darwin'
      ? [...OTHER_ONLY_KEYS, ...WIN_ONLY_KEYS, ...LINUX_ONLY_KEYS]
      : [...MAC_ONLY_KEYS, ...(platform === 'win32' ? LINUX_ONLY_KEYS : WIN_ONLY_KEYS)]
  return Object.keys(copy)
    .filter((key) => !(skipped as readonly string[]).includes(key))
    .map((key) =>
      ['about', 'hide', 'quit'].includes(key) ? format(copy[key], { name }) : copy[key]
    )
}

describe('应用菜单模板：结构沿 Electron 默认菜单', () => {
  it.each(SETTINGS_LOCALES)('macOS（%s）：role 序列与默认菜单逐项一致', (locale) => {
    expect(signature(flatten(build({ locale, updateEntries: false })))).toBe(MAC_SIGNATURE)
  })

  it.each(['win32', 'linux'] as const)(
    '%s：没有 macOS 专属 role，三个差异分支与默认一致',
    (platform) => {
      const template = build({ platform })
      expect(signature(flatten(template))).toBe(OTHER_SIGNATURE)
    }
  )

  it('三种语言的结构完全相同', () => {
    const signatures = SETTINGS_LOCALES.map((locale) => signature(flatten(build({ locale }))))
    expect(new Set(signatures).size).toBe(1)
  })

  it('role 项不写 accelerator（沿用 Electron 的默认快捷键）', () => {
    const roleItems = (items: FlatItem[], into: FlatItem[] = []): FlatItem[] => {
      for (const item of items) {
        if (item.role) into.push(item)
        if (item.submenu) roleItems(item.submenu, into)
      }
      return into
    }
    for (const platform of ['darwin', 'win32'] as const)
      for (const item of roleItems(flatten(build({ platform }))))
        expect(item.accelerator).toBeUndefined()
  })

  it.each([
    ['win32', 'Exit'],
    ['linux', 'Quit']
  ] as const)('%s 的 File 菜单取对应平台的退出文案（en-US）', (platform, expected) => {
    const fileMenu = flatten(build({ locale: 'en-US', platform }))[0]
    expect(fileMenu.role).toBe('filemenu')
    expect(fileMenu.submenu).toEqual([
      { role: 'quit', label: expected, accelerator: undefined, type: undefined, submenu: undefined }
    ])
  })

  it('Help 是空子菜单', () => {
    const help = flatten(build()).at(-1)
    expect(help?.role).toBe('help')
    expect(help?.submenu).toEqual([])
  })
})

describe('应用菜单模板：文案跟随界面语言', () => {
  it.each(SETTINGS_LOCALES)('macOS（%s）：全部 label 取自对应字典', (locale) => {
    expect(new Set(labelsOf(flatten(build({ locale, updateEntries: false }))))).toEqual(
      new Set(expectedLabels(locale, 'darwin'))
    )
  })

  it.each(SETTINGS_LOCALES)('win32（%s）：全部 label 取自对应字典', (locale) => {
    expect(new Set(labelsOf(flatten(build({ locale, platform: 'win32' }))))).toEqual(
      new Set(expectedLabels(locale, 'win32'))
    )
  })

  it('中文界面没有残留英文，英文界面没有中文', () => {
    for (const locale of ['zh-CN', 'zh-TW'] as const)
      for (const label of labelsOf(flatten(build({ locale, updateEntries: false }))))
        expect(label).not.toMatch(/[A-Za-z]/)
    for (const label of labelsOf(flatten(build({ locale: 'en-US', updateEntries: false }))))
      expect(label).not.toMatch(/[\u4e00-\u9fff]/)
  })

  it.each(SETTINGS_LOCALES)('关于、隐藏、退出里的应用名是界面里的应用名（%s）', (locale) => {
    const name = MAIN_COPY[locale].appName
    const appMenu = flatten(build({ locale, updateEntries: false }))[0].submenu ?? []
    const byRole = Object.fromEntries(
      appMenu.filter((item) => item.role).map((item) => [item.role, item.label])
    )
    expect(byRole.about).toBe(format(MENU_COPY[locale].about, { name }))
    expect(byRole.hide).toBe(format(MENU_COPY[locale].hide, { name }))
    expect(byRole.quit).toBe(format(MENU_COPY[locale].quit, { name }))
  })
})

describe('应用菜单模板：设置与检查更新两项', () => {
  it('条件全满足：紧跟在关于之后，快捷键与点击行为不变', () => {
    const actions = { openSettings: vi.fn(), checkForUpdates: vi.fn() }
    const appMenu = flatten(build({ actions }))[0].submenu ?? []
    expect(appMenu.slice(0, 3).map((item) => item.role ?? item.label)).toEqual([
      'about',
      '设置…',
      UPDATE_COPY['zh-CN'].check
    ])
    expect(appMenu[1]?.accelerator).toBe('Command+,')
    appMenu[1]?.click?.()
    appMenu[2]?.click?.()
    expect(actions.openSettings).toHaveBeenCalledTimes(1)
    expect(actions.checkForUpdates).toHaveBeenCalledTimes(1)
    expect(signature(flatten(build()))).toBe(
      MAC_SIGNATURE.replace('appmenu[about|', 'appmenu[about|ITEM|ITEM|')
    )
  })

  it('两项的文案跟随语言', () => {
    const appMenu = flatten(build({ locale: 'en-US' }))[0].submenu ?? []
    expect(appMenu.slice(1, 3).map((item) => item.label)).toEqual([
      `${MAIN_COPY['en-US'].settings}…`,
      UPDATE_COPY['en-US'].check
    ])
  })

  const missing: Array<[string, Partial<MenuTemplateInput>]> = [
    ['非 darwin', { platform: 'win32' }],
    ['非 arm64', { arch: 'x64' }],
    ['非打包态', { packaged: false }],
    ['更新入口策略关闭', { updateEntries: false }]
  ]
  it.each(missing)('条件缺一不出现：%s', (_name, overrides) => {
    const template = flatten(build(overrides))
    const labels = labelsOf(template)
    expect(labels).not.toContain('设置…')
    expect(labels).not.toContain(UPDATE_COPY['zh-CN'].check)
    expect(signature(template)).toBe(
      overrides.platform === 'win32' ? OTHER_SIGNATURE : MAC_SIGNATURE
    )
  })
})
