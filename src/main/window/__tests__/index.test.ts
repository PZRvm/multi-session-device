// @vitest-environment node
import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  construct: vi.fn(),
  registerTitleBar: vi.fn(),
  closeChild: vi.fn(),
  dev: false
}))
vi.mock('electron', () => ({
  BrowserWindow: function (options: unknown) {
    return mocks.construct(options)
  },
  shell: { openExternal: vi.fn() }
}))
vi.mock('@electron-toolkit/utils', () => ({
  is: {
    get dev() {
      return mocks.dev
    }
  }
}))
vi.mock('../../app-icon', () => ({ appIcon: undefined }))
vi.mock('../../theme', () => ({
  themeWindowBackground: () => '#fff',
  themeWindowTitleBarOverlay: () => ({ height: 40, color: '#fff', symbolColor: '#111' }),
  registerWindowTitleBar: mocks.registerTitleBar
}))
vi.mock('../wizard', () => ({ closeWizardWindow: mocks.closeChild }))
vi.mock('../settings', () => ({ closeSettingsWindow: mocks.closeChild }))
vi.mock('../logcat', () => ({ closeLogcatWindow: mocks.closeChild }))
vi.mock('../report', () => ({ closeReportWindow: mocks.closeChild }))
vi.mock('../wireless', () => ({ closeWirelessWindow: mocks.closeChild }))
vi.mock('../../locale', () => ({
  msg: () => '多会话设备',
  onLocaleChange: () => () => {}
}))

const originalPlatform = process.platform
beforeEach(() => {
  vi.clearAllMocks()
  mocks.dev = false
})
afterEach(() => {
  Object.defineProperty(process, 'platform', { value: originalPlatform })
  vi.unstubAllEnvs()
})

/** dev 下建一次主窗，返回它加载的页面地址 */
const loadURLInDev = async (): Promise<string> => {
  mocks.dev = true
  vi.stubEnv('ELECTRON_RENDERER_URL', 'http://localhost:1234')
  const window = Object.assign(new EventEmitter(), {
    webContents: { setWindowOpenHandler: vi.fn() },
    loadURL: vi.fn<(url: string) => Promise<void>>(async () => undefined),
    loadFile: vi.fn(async () => undefined),
    isDestroyed: () => false,
    show: vi.fn()
  })
  mocks.construct.mockReturnValue(window)
  const { createMainWindow } = await import('..')
  createMainWindow()
  expect(window.loadFile).not.toHaveBeenCalled()
  expect(window.loadURL).toHaveBeenCalledOnce()
  return window.loadURL.mock.calls[0][0]
}

describe('dev 下主窗的页面地址', () => {
  it('和其他窗口一样按页面名寻址，而不是 dev server 的根路径', async () => {
    expect(await loadURLInDev()).toBe('http://localhost:1234/index.html')
  })

  it('落在 updates 域的可信页面名单里——主窗一挂载就会拉更新状态', async () => {
    const { isTrustedUpdatePage } = await import('../../updates/details')
    expect(isTrustedUpdatePage(await loadURLInDev())).toBe(true)
  })
})

describe('主窗平台顶部配置', () => {
  it.each(['win32', 'darwin', 'linux'])('%s 保留对应平台窗口样式', async (platform) => {
    Object.defineProperty(process, 'platform', { value: platform })
    const window = Object.assign(new EventEmitter(), {
      webContents: { setWindowOpenHandler: vi.fn() },
      loadFile: vi.fn(async () => undefined),
      isDestroyed: () => false,
      show: vi.fn()
    })
    mocks.construct.mockReturnValue(window)
    const { createMainWindow, getMainWindow } = await import('..')
    createMainWindow()
    const options = mocks.construct.mock.calls[0][0]
    expect(options).toMatchObject({ width: 900, height: 670, webPreferences: { sandbox: true } })
    if (platform === 'win32') {
      expect(options).toMatchObject({
        titleBarStyle: 'hidden',
        titleBarOverlay: { height: 40, color: '#fff', symbolColor: '#111' }
      })
      expect(mocks.registerTitleBar).toHaveBeenCalledWith(window)
    } else {
      expect(options).not.toHaveProperty('titleBarOverlay')
      expect(mocks.registerTitleBar).not.toHaveBeenCalled()
      if (platform === 'darwin') {
        expect(options).toMatchObject({
          titleBarStyle: 'hiddenInset',
          trafficLightPosition: { x: 14, y: 12 }
        })
      } else expect(options).not.toHaveProperty('titleBarStyle')
    }
    const preventDefault = vi.fn()
    window.emit('page-title-updated', { preventDefault })
    expect(preventDefault).toHaveBeenCalledOnce()
    window.emit('ready-to-show')
    expect(window.show).toHaveBeenCalledOnce()
    expect(getMainWindow()).toBe(window)
    window.emit('closed')
    expect(getMainWindow()).toBeNull()
    expect(mocks.closeChild).toHaveBeenCalledTimes(5)
  })
})
