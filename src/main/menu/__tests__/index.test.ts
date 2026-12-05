// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MenuItemConstructorOptions } from 'electron'
import { IPC_CHANNELS } from '@shared/ipc-channels'
import type { SettingsLocale } from '@shared/i18n'

type Template = MenuItemConstructorOptions[]
interface FlatItem {
  role?: string
  label?: string
  submenu?: FlatItem[]
}

const mocks = vi.hoisted(() => {
  let current: SettingsLocale = 'zh-CN'
  return {
    state: (): SettingsLocale => current,
    setState: (locale: SettingsLocale): void => {
      current = locale
    },
    setApplicationMenu: vi.fn(),
    buildFromTemplate: vi.fn((template: Template): { template: Template } => ({ template })),
    isPackaged: true,
    handle: vi.fn(),
    on: vi.fn(),
    windows: [{ webContents: { send: vi.fn() } }, { webContents: { send: vi.fn() } }],
    loadLocaleState: vi.fn(),
    persistLocaleState: vi.fn()
  }
})
vi.mock('electron', () => ({
  app: {
    get isPackaged() {
      return mocks.isPackaged
    }
  },
  Menu: {
    setApplicationMenu: mocks.setApplicationMenu,
    buildFromTemplate: mocks.buildFromTemplate
  },
  ipcMain: { handle: mocks.handle, on: mocks.on },
  BrowserWindow: { getAllWindows: () => mocks.windows }
}))
vi.mock('../../updatePolicy', () => ({
  updatePolicy: { showHeaderEntry: true, showSettingsEntry: false },
  updateTestBuild: false
}))
vi.mock('../../locale/store', () => ({
  loadLocaleState: mocks.loadLocaleState,
  getLocaleState: mocks.state,
  updateLocaleState: mocks.setState,
  persistLocaleState: mocks.persistLocaleState
}))

import { registerLocaleIpc } from '../../locale'
import { installApplicationMenu } from '..'

type Handler = (...args: unknown[]) => unknown
const handlerOf = (channel: string): Handler => {
  const call = mocks.handle.mock.calls.find(([ch]) => ch === channel)
  if (call === undefined) throw new Error(`未注册 ${channel}`)
  return call[1] as Handler
}

// 打包态与「设置/检查更新」的出现条件都钉在 darwin arm64，测试不依赖宿主
const descriptors = {
  platform: Object.getOwnPropertyDescriptor(process, 'platform'),
  arch: Object.getOwnPropertyDescriptor(process, 'arch')
}
const override = (name: 'platform' | 'arch', value: string): void => {
  Object.defineProperty(process, name, { value, configurable: true })
}

const lastTemplate = (): FlatItem[] =>
  mocks.buildFromTemplate.mock.calls.at(-1)?.[0] as unknown as FlatItem[]

const flatten = (items: FlatItem[], into: FlatItem[] = []): FlatItem[] => {
  for (const item of items) {
    into.push({ role: (item as { role?: string }).role?.toLowerCase(), label: item.label })
    if (item.submenu) flatten(item.submenu, into)
  }
  return into
}

const labels = (): string[] => flatten(lastTemplate()).map((item) => item.label ?? '')

const actions = { openSettings: vi.fn(), checkForUpdates: vi.fn() }
let unbind: () => void = () => {}

describe('应用菜单安装', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.persistLocaleState.mockResolvedValue(undefined)
    mocks.setState('zh-CN')
    mocks.isPackaged = true
    override('platform', 'darwin')
    override('arch', 'arm64')
    registerLocaleIpc()
  })

  afterEach(() => {
    unbind()
    for (const [name, descriptor] of Object.entries(descriptors))
      if (descriptor) Object.defineProperty(process, name, descriptor)
  })

  it('安装即按当前语言装一次；打包态含设置与检查更新', () => {
    unbind = installApplicationMenu(actions)
    expect(mocks.setApplicationMenu).toHaveBeenCalledTimes(1)
    expect(labels()).toEqual(
      expect.arrayContaining(['关于多会话设备', '设置…', '检查更新', '服务', '显示', '帮助'])
    )
  })

  it('locale:set 切换语言后以新语言重建', async () => {
    unbind = installApplicationMenu(actions)
    await handlerOf(IPC_CHANNELS.localeSet)({}, 'en-US')
    expect(mocks.setApplicationMenu).toHaveBeenCalledTimes(2)
    expect(labels()).toEqual(
      expect.arrayContaining([
        'About Multi-Session Devices',
        'Settings…',
        'Check for updates',
        'View'
      ])
    )
    expect(labels().some((label) => /[\u4e00-\u9fff]/.test(label))).toBe(false)

    await handlerOf(IPC_CHANNELS.localeSet)({}, 'zh-TW')
    expect(mocks.setApplicationMenu).toHaveBeenCalledTimes(3)
    expect(labels()).toEqual(
      expect.arrayContaining(['關於多會話裝置', '設定…', '檢查更新', '顯示方式'])
    )
  })

  it('非法 locale 不重建菜单', async () => {
    unbind = installApplicationMenu(actions)
    await expect(handlerOf(IPC_CHANNELS.localeSet)({}, 'fr-FR')).rejects.toThrow('非法的 locale')
    expect(mocks.setApplicationMenu).toHaveBeenCalledTimes(1)
  })

  it('解绑后语言切换不再重建菜单', async () => {
    unbind = installApplicationMenu(actions)
    unbind()
    await handlerOf(IPC_CHANNELS.localeSet)({}, 'en-US')
    expect(mocks.setApplicationMenu).toHaveBeenCalledTimes(1)
  })

  it('非打包态：不装「设置…」「检查更新」', () => {
    mocks.isPackaged = false
    unbind = installApplicationMenu(actions)
    expect(labels()).toEqual(expect.arrayContaining(['关于多会话设备', '服务', '帮助']))
    expect(labels()).not.toContain('设置…')
    expect(labels()).not.toContain('检查更新')
  })

  it('非 arm64：不装「设置…」「检查更新」', () => {
    override('arch', 'x64')
    unbind = installApplicationMenu(actions)
    expect(labels()).toEqual(expect.arrayContaining(['关于多会话设备', '服务', '帮助']))
    expect(labels()).not.toContain('设置…')
    expect(labels()).not.toContain('检查更新')
  })

  it('win32：装的是非 macOS 结构', () => {
    override('platform', 'win32')
    unbind = installApplicationMenu(actions)
    expect(mocks.setApplicationMenu).toHaveBeenCalledTimes(1)
    const template = lastTemplate()
    expect((template[0] as { role?: string }).role).toBe('fileMenu')
    expect(labels()).toEqual(expect.arrayContaining(['退出', '关闭', '文件', '显示', '帮助']))
    expect(labels()).not.toContain('设置…')
  })
})
