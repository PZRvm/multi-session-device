import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_LOCALE,
  ERRORS_COPY,
  format,
  isSettingsLocale,
  LANGUAGE_OPTIONS,
  MAIN_COPY,
  MENU_COPY,
  SETTINGS_COPY,
  SETTINGS_LOCALES,
  UPDATE_COPY,
  WIZARD_COPY
} from '@shared/i18n'
import { RECORDING_COPY } from '@shared/i18n/recording'
import { SCREENSHOT_EDITOR_COPY } from '@shared/i18n/screenshotEditor'
import { normalizeAdvancedSettings } from '@shared/settings-contract'
import type { WizardCapabilities } from '@shared/types'

describe('i18n 语言闭集', () => {
  it('三语闭集与缺省值', () => {
    expect(SETTINGS_LOCALES).toEqual(['zh-CN', 'zh-TW', 'en-US'])
    expect(DEFAULT_LOCALE).toBe('zh-CN')
    for (const locale of SETTINGS_LOCALES) expect(isSettingsLocale(locale)).toBe(true)
  })

  it('守卫拒绝闭集外的值', () => {
    for (const bad of [undefined, null, '', 'zh', 'fr-FR', 'ZH-CN', 1, {}, ['zh-CN']]) {
      expect(isSettingsLocale(bad)).toBe(false)
    }
  })

  it('语言选项与闭集一致（同序），标签自名且非空', () => {
    expect(LANGUAGE_OPTIONS.map((option) => option.value)).toEqual(SETTINGS_LOCALES)
    for (const option of LANGUAGE_OPTIONS) {
      expect(option.label.trim().length).toBeGreaterThan(0)
    }
  })
})

describe('i18n 字典键齐性（每域三语同键闭集）', () => {
  it('settings 域三语键全等且无空文案', () => {
    const base = Object.keys(SETTINGS_COPY['zh-CN']).sort()
    expect(base.length).toBeGreaterThan(0)
    for (const locale of SETTINGS_LOCALES) {
      expect(Object.keys(SETTINGS_COPY[locale]).sort()).toEqual(base)
      expect(Object.values(SETTINGS_COPY[locale]).every((text) => text.trim().length > 0)).toBe(
        true
      )
    }
  })

  it('errors 域三语键全等且无空文案', () => {
    const base = Object.keys(ERRORS_COPY['zh-CN']).sort()
    expect(base.length).toBeGreaterThan(0)
    for (const locale of SETTINGS_LOCALES) {
      expect(Object.keys(ERRORS_COPY[locale]).sort()).toEqual(base)
      expect(Object.values(ERRORS_COPY[locale]).every((text) => text.trim().length > 0)).toBe(true)
    }
  })

  it('recording 域三语键全等且无空文案', () => {
    const base = Object.keys(RECORDING_COPY['zh-CN']).sort()
    expect(base.length).toBeGreaterThan(0)
    for (const locale of SETTINGS_LOCALES) {
      expect(Object.keys(RECORDING_COPY[locale]).sort()).toEqual(base)
      expect(Object.values(RECORDING_COPY[locale]).every((text) => text.trim().length > 0)).toBe(
        true
      )
    }
  })

  it('recording 域占位符三语一致', () => {
    const tokens = (text: string): string =>
      [...text.matchAll(/\{(\w+)\}/g)]
        .map((match) => match[1])
        .sort()
        .join(',')
    const base = RECORDING_COPY['zh-CN']
    for (const locale of SETTINGS_LOCALES)
      for (const key of Object.keys(base))
        expect(tokens(RECORDING_COPY[locale][key as keyof typeof base])).toBe(tokens(base[key]))
  })

  it('menu 域三语键全等且无空文案', () => {
    const base = Object.keys(MENU_COPY['zh-CN']).sort()
    expect(base.length).toBeGreaterThan(0)
    for (const locale of SETTINGS_LOCALES) {
      expect(Object.keys(MENU_COPY[locale]).sort()).toEqual(base)
      expect(Object.values(MENU_COPY[locale]).every((text) => text.trim().length > 0)).toBe(true)
    }
  })

  it('menu 域占位符三语一致，且只有关于/隐藏/退出带 {name}', () => {
    const tokens = (text: string): string =>
      [...text.matchAll(/\{(\w+)\}/g)]
        .map((match) => match[1])
        .sort()
        .join(',')
    const base = MENU_COPY['zh-CN']
    for (const locale of SETTINGS_LOCALES)
      for (const key of Object.keys(base))
        expect(tokens(MENU_COPY[locale][key as keyof typeof base])).toBe(tokens(base[key]))
    const withName = Object.keys(base).filter((key) => tokens(base[key as keyof typeof base]))
    expect(withName.sort()).toEqual(['about', 'hide', 'quit'])
  })

  it('screenshotEditor 域三语键全等（含嵌套 tools/colors 组）且无空文案', () => {
    const base = SCREENSHOT_EDITOR_COPY['zh-CN']
    expect(Object.keys(base).sort()).toEqual([
      'colors',
      'copied',
      'copy',
      'cropCancel',
      'cropConfirm',
      'download',
      'failed',
      'fontLarge',
      'fontMedium',
      'fontSize',
      'fontSmall',
      'loading',
      'mosaicBrush',
      'mosaicRect',
      'paletteAria',
      'redo',
      'saved',
      'slotSwitched',
      'strokeMedium',
      'strokeThick',
      'strokeThin',
      'toolbarAria',
      'tools',
      'undo',
      'weightAria'
    ])
    for (const locale of SETTINGS_LOCALES) {
      expect(Object.keys(SCREENSHOT_EDITOR_COPY[locale]).sort()).toEqual(Object.keys(base).sort())
      expect(Object.keys(SCREENSHOT_EDITOR_COPY[locale].tools).sort()).toEqual(
        Object.keys(base.tools).sort()
      )
      expect(Object.keys(SCREENSHOT_EDITOR_COPY[locale].colors).sort()).toEqual(
        Object.keys(base.colors).sort()
      )
      for (const value of Object.values(SCREENSHOT_EDITOR_COPY[locale]))
        if (typeof value === 'string') expect(value.trim().length).toBeGreaterThan(0)
      for (const group of [
        SCREENSHOT_EDITOR_COPY[locale].tools,
        SCREENSHOT_EDITOR_COPY[locale].colors
      ])
        for (const value of Object.values(group)) expect(value.trim().length).toBeGreaterThan(0)
    }
  })

  it('screenshotEditor 域占位符三语一致', () => {
    const tokens = (text: string): string =>
      [...text.matchAll(/\{(\w+)\}/g)]
        .map((match) => match[1])
        .sort()
        .join(',')
    const base = SCREENSHOT_EDITOR_COPY['zh-CN']
    for (const locale of SETTINGS_LOCALES)
      for (const key of Object.keys(base)) {
        const value = base[key as keyof typeof base]
        const other = SCREENSHOT_EDITOR_COPY[locale][key as keyof typeof base]
        if (typeof value === 'string' && typeof other === 'string')
          expect(tokens(other)).toBe(tokens(value))
      }
  })
})

// 简体与异体字清单：对 U+4E00–U+9FFF 逐字做系统的 Hans-Hant 转换，会变的字都在这里
// （2550 个）。zh-TW 文案里出现清单里的字就判为简体混入。转换器会改、而繁体自己也用的
// 多义字（例如「占」，繁体里只用于占卜，占用应写作佔用）目前一个都没有；以后真遇到误伤，
// 在这里加例外并在注释里写明是哪个字、为什么
const SIMPLIFIED = new Set(
  readFileSync(join(__dirname, 'fixtures', 'simplified-chars.txt'), 'utf8')
)

describe('i18n 繁体文案不带简体字', () => {
  const stringsOf = (value: unknown, out: string[] = []): string[] => {
    if (typeof value === 'string') out.push(value)
    else if (value && typeof value === 'object')
      Object.values(value).forEach((x) => stringsOf(x, out))
    return out
  }
  const domains = {
    settings: SETTINGS_COPY,
    errors: ERRORS_COPY,
    mainWindow: MAIN_COPY,
    wizard: WIZARD_COPY,
    recording: RECORDING_COPY,
    screenshotEditor: SCREENSHOT_EDITOR_COPY,
    updates: UPDATE_COPY,
    menu: MENU_COPY
  }

  it('清单认得常见简体字，不误伤繁体与繁简同形的字', () => {
    for (const ch of '设开选择网络删复销关闭务还编页图变点击软')
      expect(SIMPLIFIED.has(ch)).toBe(true)
    for (const ch of '設開選擇網絡刪除復銷關閉務還編頁圖變點擊軟枚卓撤里台面')
      expect(SIMPLIFIED.has(ch)).toBe(false)
  })

  it.each(Object.entries(domains))('%s 域的 zh-TW 文案不含简体字', (_name, domain) => {
    const copy = (domain as Record<string, Record<string, unknown>>)['zh-TW']
    const texts = stringsOf(copy)
    expect(texts.length).toBeGreaterThan(0)
    for (const text of texts) {
      const simplified = [...text].filter((ch) => SIMPLIFIED.has(ch))
      expect(simplified, `出现简体字：${text}`).toEqual([])
    }
  })
})

describe('i18n 同一动作在菜单与应用里同名', () => {
  // 评审记录 2026-12-05-branch-review 的 P2：菜单「编辑」曾取 macOS 系统菜单的「拷贝 / 還原」，
  // 与截图编辑器工具栏的「复制 / 撤销」不一致。这里把两处绑在一起
  it.each(SETTINGS_LOCALES)('%s：菜单的撤销、复制与截图编辑器同名', (locale) => {
    expect(MENU_COPY[locale].undo).toBe(SCREENSHOT_EDITOR_COPY[locale].undo)
    expect(SCREENSHOT_EDITOR_COPY[locale].copy.startsWith(MENU_COPY[locale].copy)).toBe(true)
  })
})

describe('errors 域按 locale 出文案（settings-contract 接线）', () => {
  const capabilities = {
    fields: {
      internalStorageMiB: { min: 0, max: null, step: null, disabledReason: null },
      cpuCores: { min: 1, max: null, step: null, disabledReason: null },
      ramMiB: { min: 1, max: null, step: null, disabledReason: null },
      vmHeapMiB: { min: 1, max: null, step: null, disabledReason: null }
    },
    quickBootAvailable: false,
    quickBootDisabledReason: null,
    webcamDeviceIds: [],
    skinIds: []
  } as unknown as WizardCapabilities

  const badStorageInput = {
    skinRef: null,
    frontCamera: { mode: 'emulated', deviceId: null },
    rearCamera: { mode: 'emulated', deviceId: null },
    networkSpeed: null,
    networkLatency: null,
    orientation: null,
    bootMode: 'cold',
    internalStorageMiB: 1.5,
    cpuCores: 4,
    graphics: 'auto',
    ramMiB: 2048,
    vmHeapMiB: 512,
    preferredAbi: 'optimal'
  } as const

  it('缺省 zh-CN：校验错误为中文', () => {
    const result = normalizeAdvancedSettings(badStorageInput, capabilities)
    expect(result.errors.internalStorageMiB).toBe('内部存储（MiB）需要整数')
  })

  it('传 en-US：同一输入产出英文错误', () => {
    const result = normalizeAdvancedSettings(badStorageInput, capabilities, 'en-US')
    expect(result.errors.internalStorageMiB).toBe('Internal storage (MiB) must be an integer')
  })
})

describe('format 模板插值', () => {
  it('{name} 占位替换为字符串或数字参数', () => {
    expect(format('启动 {name} 失败', { name: 'Pixel_2' })).toBe('启动 Pixel_2 失败')
    expect(format('{count} 台设备', { count: 3 })).toBe('3 台设备')
    expect(format('{a}/{b}', { a: 1, b: 'x' })).toBe('1/x')
  })

  it('缺参原样保留（含花括号），无参模板原样返回', () => {
    expect(format('启动 {name} 失败', {})).toBe('启动 {name} 失败')
    expect(format('启动 {name} 失败', { other: 1 })).toBe('启动 {name} 失败')
    expect(format('启动 {name} 失败')).toBe('启动 {name} 失败')
  })

  it('非占位花括号语法不误伤', () => {
    expect(format('{} {1} {a b} {name', { name: 1 })).toBe('{} {1} {a b} {name')
    expect(format('{name}', { name: 1 })).toBe('1')
  })
})
