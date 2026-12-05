// @vitest-environment node
import { EventEmitter } from 'node:events'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { IPC_CHANNELS } from '@shared/ipc-channels'
import { ERRORS_COPY, type SettingsLocale } from '@shared/i18n'
import type { BrowserWindow } from 'electron'

const mocks = vi.hoisted(() => {
  let current: SettingsLocale = 'zh-CN'
  return {
    state: (): SettingsLocale => current,
    setState: (locale: SettingsLocale): SettingsLocale => {
      current = locale
      return current
    },
    handle: vi.fn(),
    on: vi.fn(),
    windows: [] as { webContents: { send: unknown } }[],
    loadLocaleState: vi.fn(),
    persistLocaleState: vi.fn()
  }
})
vi.mock('electron', () => ({
  ipcMain: { handle: mocks.handle, on: mocks.on },
  BrowserWindow: { getAllWindows: () => mocks.windows }
}))
vi.mock('../../locale/store', () => ({
  loadLocaleState: mocks.loadLocaleState,
  getLocaleState: mocks.state,
  updateLocaleState: mocks.setState,
  persistLocaleState: mocks.persistLocaleState
}))

import { registerLocaleIpc } from '../../locale'
import { followLocaleTitle } from '../localeTitle'

type Handler = (...args: unknown[]) => unknown
const handlerOf = (channel: string): Handler => {
  const call = mocks.handle.mock.calls.find(([ch]) => ch === channel)
  if (call === undefined) throw new Error(`未注册 ${channel}`)
  return call[1] as Handler
}

interface FakeWindow extends EventEmitter {
  isDestroyed: () => boolean
  setTitle: ReturnType<typeof vi.fn>
}

const makeWindow = (): FakeWindow => {
  const window = new EventEmitter() as FakeWindow
  window.isDestroyed = () => false
  window.setTitle = vi.fn()
  return window
}

describe('窗口标题跟随界面语言', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.setState('zh-CN')
    mocks.windows.length = 0
    registerLocaleIpc()
  })

  it('切换语言后按新语言重新取词', async () => {
    const window = makeWindow()
    followLocaleTitle(window as unknown as BrowserWindow, 'windowTitle')
    expect(window.setTitle).not.toHaveBeenCalled()

    await handlerOf(IPC_CHANNELS.localeSet)({}, 'en-US')
    expect(window.setTitle).toHaveBeenCalledWith(ERRORS_COPY['en-US'].windowTitle)
    await handlerOf(IPC_CHANNELS.localeSet)({}, 'zh-TW')
    expect(window.setTitle).toHaveBeenLastCalledWith(ERRORS_COPY['zh-TW'].windowTitle)
  })

  it('窗口关闭后不再更新', async () => {
    const window = makeWindow()
    followLocaleTitle(window as unknown as BrowserWindow, 'windowTitle')
    window.emit('closed')

    await handlerOf(IPC_CHANNELS.localeSet)({}, 'en-US')
    expect(window.setTitle).not.toHaveBeenCalled()
  })

  it('已销毁的窗口不被触碰', async () => {
    const window = makeWindow()
    followLocaleTitle(window as unknown as BrowserWindow, 'windowTitle')
    window.isDestroyed = () => true

    await handlerOf(IPC_CHANNELS.localeSet)({}, 'en-US')
    expect(window.setTitle).not.toHaveBeenCalled()
  })

  it('多扇窗口各自更新各自的标题', async () => {
    const main = makeWindow()
    const settings = makeWindow()
    followLocaleTitle(main as unknown as BrowserWindow, 'windowTitle')
    followLocaleTitle(settings as unknown as BrowserWindow, 'settingsWindowTitle')

    await handlerOf(IPC_CHANNELS.localeSet)({}, 'en-US')
    expect(main.setTitle).toHaveBeenCalledWith(ERRORS_COPY['en-US'].windowTitle)
    expect(settings.setTitle).toHaveBeenCalledWith(ERRORS_COPY['en-US'].settingsWindowTitle)
  })
})
