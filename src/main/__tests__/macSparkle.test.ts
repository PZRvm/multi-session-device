// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

interface NativeCommand {
  action: string
  version?: string
}

const mocks = vi.hoisted(() => {
  class MiniEmitter {
    private map = new Map<string, Array<(...args: unknown[]) => void>>()
    on(event: string, listener: (...args: unknown[]) => void): this {
      const list = this.map.get(event) ?? []
      list.push(listener)
      this.map.set(event, list)
      return this
    }
    prependListener(event: string, listener: (...args: unknown[]) => void): this {
      const list = this.map.get(event) ?? []
      list.unshift(listener)
      this.map.set(event, list)
      return this
    }
    emit(event: string, ...args: unknown[]): boolean {
      const list = [...(this.map.get(event) ?? [])]
      for (const fn of list) fn(...args)
      return list.length > 0
    }
    removeAllListeners(): this {
      this.map.clear()
      return this
    }
  }
  const native = {
    initialize: vi.fn<(cb: (json: string) => void) => void>(),
    command: vi.fn<(action: string, version?: string) => void>()
  }
  const autoUpdater = Object.assign(new MiniEmitter(), {
    autoDownload: true,
    autoInstallOnAppQuit: true,
    allowPrerelease: true,
    allowDowngrade: true,
    checkForUpdates: vi.fn(async () => {}),
    downloadUpdate: vi.fn(async () => {}),
    quitAndInstall: vi.fn()
  })
  const showMessageBox = vi.fn(async () => ({ response: 1 }))
  const showUpdateDetails = vi.fn(
    async (): Promise<{ version: string; action: 'download' | 'install' }> => ({
      version: '90.0.2',
      action: 'install'
    })
  )
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>()
  const app = Object.assign(new MiniEmitter(), {
    isPackaged: true,
    getVersion: () => '90.0.1',
    getAppPath: () => '/test/app',
    quit: vi.fn()
  })
  return {
    native,
    autoUpdater,
    showMessageBox,
    showUpdateDetails,
    handlers,
    app,
    loadError: false,
    policy: { showHeaderEntry: true, showSettingsEntry: true }
  }
})

vi.mock('electron', () => ({
  app: mocks.app,
  BrowserWindow: { getFocusedWindow: () => null },
  dialog: { showMessageBox: mocks.showMessageBox },
  ipcMain: {
    handle: (channel: string, handler: (event: unknown, ...args: unknown[]) => unknown) => {
      mocks.handlers.set(channel, handler)
    }
  }
}))

vi.mock('node:module', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:module')>()
  const mod = actual.Module as unknown as {
    _load?: (request: string, parent: unknown, isMain: boolean) => unknown
  }
  const originalLoad = mod._load
  if (originalLoad) {
    mod._load = function patchedLoad(request: string, parent: unknown, isMain: boolean) {
      if (request === 'electron-updater') return { autoUpdater: mocks.autoUpdater }
      return originalLoad.call(this, request, parent, isMain)
    }
  }
  return {
    ...actual,
    createRequire: () => () => {
      if (mocks.loadError) throw new Error('missing native bridge')
      return mocks.native
    }
  }
})

vi.mock('electron-updater', () => ({
  autoUpdater: mocks.autoUpdater
}))

vi.mock('../updatePolicy', () => ({
  updatePolicy: mocks.policy,
  updateTestBuild: false
}))

vi.mock('../updates/details', () => ({
  isTrustedUpdatePage: (url: string) => url.startsWith('file://'),
  showUpdateDetails: mocks.showUpdateDetails
}))

vi.mock('../locale/store', () => ({
  getLocaleState: () => 'zh-CN'
}))

vi.mock('../app-icon', () => ({
  appIcon: undefined
}))

const origPlatform = Object.getOwnPropertyDescriptor(process, 'platform')
const origArch = Object.getOwnPropertyDescriptor(process, 'arch')
const origResourcesPath = Object.getOwnPropertyDescriptor(process, 'resourcesPath')

function setProcessEnv(platform: NodeJS.Platform, arch: string): void {
  Object.defineProperty(process, 'platform', { value: platform, configurable: true })
  Object.defineProperty(process, 'arch', { value: arch, configurable: true })
  Object.defineProperty(process, 'resourcesPath', {
    value: '/test/resources',
    configurable: true
  })
}

const tick = (): Promise<void> => new Promise((resolve) => setImmediate(resolve))

describe('macOS Sparkle standard UI & install gating', () => {
  let commands: NativeCommand[] = []
  let callback: ((json: string) => void) | undefined
  let generation = 0

  beforeEach(() => {
    vi.resetModules()
    commands = []
    callback = undefined
    generation = 0
    mocks.loadError = false
    mocks.policy.showHeaderEntry = true
    mocks.policy.showSettingsEntry = true
    mocks.handlers.clear()
    mocks.app.removeAllListeners()
    mocks.autoUpdater.removeAllListeners()
    mocks.app.isPackaged = true
    mocks.app.quit.mockReset()
    mocks.showMessageBox.mockReset()
    mocks.showMessageBox.mockResolvedValue({ response: 1 })
    mocks.showUpdateDetails.mockReset()
    mocks.showUpdateDetails.mockResolvedValue({ version: '90.0.2', action: 'install' })
    mocks.autoUpdater.checkForUpdates.mockReset()
    mocks.autoUpdater.downloadUpdate.mockReset()
    mocks.autoUpdater.quitAndInstall.mockReset()
    mocks.native.initialize.mockReset()
    mocks.native.initialize.mockImplementation((cb) => {
      callback = cb
    })
    mocks.native.command.mockReset()
    mocks.native.command.mockImplementation((action, version) => {
      commands.push({ action, version })
      if (action === 'check') generation++
    })
    mocks.app.quit.mockImplementation(() => {
      const event = {
        defaultPrevented: false,
        preventDefault() {
          this.defaultPrevented = true
        }
      }
      mocks.app.emit('before-quit', event)
    })
    setProcessEnv('darwin', 'arm64')
  })

  afterEach(() => {
    if (origPlatform) Object.defineProperty(process, 'platform', origPlatform)
    if (origArch) Object.defineProperty(process, 'arch', origArch)
    if (origResourcesPath) Object.defineProperty(process, 'resourcesPath', origResourcesPath)
  })

  const emitNative = (type: string, fields: Record<string, unknown> = {}): void => {
    callback?.(JSON.stringify({ generation, type, version: '90.0.2', ...fields }))
  }

  it('createMacSparkle handles present(), standard window intent events, and R2 candidate changes', async () => {
    const { createMacSparkle } = await import('../updates/macSparkle')
    const requestDownload = vi.fn()
    const requestInstall = vi.fn()
    const userCancelled = vi.fn()
    const sparkle = createMacSparkle({
      available: vi.fn(),
      latest: vi.fn(),
      downloaded: vi.fn(),
      progress: vi.fn(),
      installFailure: vi.fn(),
      cancelFailure: vi.fn(),
      lateCancellation: vi.fn(),
      requestDownload,
      requestInstall,
      userCancelled
    })

    expect(sparkle.present()).toBe(false)
    const checkPromise = sparkle.check()
    expect(sparkle.present()).toBe(false)
    emitNative('available', { notes: '## Notes', date: Date.now() })
    await checkPromise

    expect(sparkle.present()).toBe(true)
    expect(commands.at(-1)).toEqual({ action: 'present', version: '90.0.2' })

    // Version mismatch or wrong phase must be ignored
    emitNative('user-download', { version: '90.0.1' })
    emitNative('user-install')
    expect(requestDownload).not.toHaveBeenCalled()
    expect(requestInstall).not.toHaveBeenCalled()

    emitNative('user-download')
    expect(requestDownload).toHaveBeenCalledOnce()

    const downloadPromise = sparkle.download('90.0.2')
    expect(sparkle.present()).toBe(true)
    emitNative('ready')
    await downloadPromise
    expect(sparkle.present()).toBe(true)

    emitNative('user-install', { version: '90.0.1' })
    expect(requestInstall).not.toHaveBeenCalled()
    emitNative('user-install')
    expect(requestInstall).toHaveBeenCalledOnce()

    // Simulate install + quit authorization
    sparkle.install()
    expect(sparkle.present()).toBe(false)
    expect(sparkle.canQuitForInstall()).toBe(true)

    emitNative('user-cancel')
    await tick()
    expect(sparkle.canQuitForInstall()).toBe(false)
    emitNative('cancelled')
    await tick()
    expect(userCancelled).toHaveBeenCalledOnce()
    expect(sparkle.isActive()).toBe(false)

    // R2: download retry re-checks and returns changed candidate instead of consuming permission
    const retryCheck = sparkle.check()
    emitNative('available')
    await retryCheck
    const failedDownload = sparkle.download('90.0.2').catch((error: unknown) => error)
    emitNative('error', { message: 'network error' })
    await failedDownload
    emitNative('cycle-finished')

    const downloadsBeforeRetry = commands.filter((item) => item.action === 'download').length
    const retryDownload = sparkle.download('90.0.2')
    await tick()
    emitNative('available', { version: '90.0.3' })
    await expect(retryDownload).resolves.toMatchObject({
      candidate: expect.objectContaining({ version: '90.0.3' })
    })
    expect(commands.filter((item) => item.action === 'download')).toHaveLength(downloadsBeforeRetry)
  })

  it('registerUpdates routes macOS UI to Sparkle standard window and enforces save/canInstall gates', async () => {
    const { registerUpdates } = await import('../updates')
    const sender = {
      mainFrame: { url: 'file:///app/index.html' },
      send: vi.fn()
    }
    const win = {
      webContents: sender,
      isDestroyed: () => false
    } as unknown as import('electron').BrowserWindow

    const save = vi.fn(async () => {})
    const resume = vi.fn()
    let installAllowed = true
    let isBusy = false

    registerUpdates({
      windows: () => [win],
      busy: () => isBusy,
      save,
      resume,
      canInstall: () => installAllowed
    })

    await tick()
    expect(commands.map((c) => c.action)).toEqual(['check'])
    emitNative('available')
    await tick()

    // Untrusted frame / extra args rejected
    const detailsHandler = mocks.handlers.get('updates:show-details')!
    await expect(
      Promise.resolve().then(() =>
        detailsHandler({ sender, senderFrame: { url: 'https://evil.example' } })
      )
    ).rejects.toThrow()
    await expect(
      Promise.resolve().then(() => detailsHandler({ sender, senderFrame: sender.mainFrame }, 'x'))
    ).rejects.toThrow()

    // Trusted details IPC opens standard Sparkle window instead of HTML details window
    await detailsHandler({ sender, senderFrame: sender.mainFrame })
    expect(mocks.showUpdateDetails).not.toHaveBeenCalled()
    expect(commands.at(-1)).toEqual({ action: 'present', version: '90.0.2' })

    // Download via standard window does not auto-install
    emitNative('user-download')
    await tick()
    expect(commands.at(-1)).toEqual({ action: 'download', version: '90.0.2' })
    emitNative('ready')
    await tick()
    expect(commands.some((c) => c.action === 'install')).toBe(false)

    // Blocked by canInstall() === false -> cancels staged Sparkle update
    installAllowed = false
    emitNative('user-install')
    await tick()
    expect(commands.at(-1)).toEqual({ action: 'cancel', version: undefined })
    expect(save).not.toHaveBeenCalled()
    emitNative('cancelled')
    await tick()

    // Re-check -> download -> busy blocks install and shows failure dialog
    const checkHandler = mocks.handlers.get('updates:check')!
    const recheck1 = checkHandler({ sender, senderFrame: sender.mainFrame })
    await tick()
    emitNative('available')
    await recheck1
    emitNative('user-download')
    await tick()
    emitNative('ready')
    await tick()

    installAllowed = true
    isBusy = true
    emitNative('user-install')
    await tick()
    expect(commands.at(-1)).toEqual({ action: 'cancel', version: undefined })
    emitNative('cancelled')
    await tick()
    expect(mocks.showMessageBox).toHaveBeenCalledOnce()

    // Re-check -> download -> save failure blocks install, resumes, cancels, and notifies
    const recheck2 = checkHandler({ sender, senderFrame: sender.mainFrame })
    await tick()
    emitNative('available')
    await recheck2
    emitNative('user-download')
    await tick()
    emitNative('ready')
    await tick()

    isBusy = false
    save.mockRejectedValueOnce(new Error('store write failed'))
    emitNative('user-install')
    await tick()
    expect(resume).toHaveBeenCalledOnce()
    expect(commands.some((c) => c.action === 'install')).toBe(false)
    expect(commands.at(-1)).toEqual({ action: 'cancel', version: undefined })
    emitNative('cancelled')
    await tick()
    expect(mocks.showMessageBox).toHaveBeenCalledTimes(2)

    // Happy path: save succeeds -> authorizes Sparkle install without duplicate confirm modal
    const recheck3 = checkHandler({ sender, senderFrame: sender.mainFrame })
    await tick()
    emitNative('available')
    await recheck3
    emitNative('user-download')
    await tick()
    emitNative('ready')
    await tick()

    emitNative('user-install')
    await tick()
    expect(save).toHaveBeenCalledTimes(2)
    expect(commands.at(-1)).toEqual({ action: 'install', version: '90.0.2' })
    expect(mocks.showMessageBox).toHaveBeenCalledTimes(2)
  })

  it('registerUpdates cancels active Sparkle cycle before normal quit on macOS', async () => {
    const { registerUpdates } = await import('../updates')
    const sender = {
      mainFrame: { url: 'file:///app/index.html' },
      send: vi.fn()
    }
    const win = {
      webContents: sender,
      isDestroyed: () => false
    } as unknown as import('electron').BrowserWindow

    registerUpdates({
      windows: () => [win],
      busy: () => false,
      save: async () => {},
      resume: () => {},
      canInstall: () => true
    })

    await tick()
    emitNative('available')
    await tick()
    emitNative('user-download')
    await tick()
    emitNative('ready')
    await tick()

    const quitEvent = {
      defaultPrevented: false,
      preventDefault() {
        this.defaultPrevented = true
      }
    }
    mocks.app.emit('before-quit', quitEvent)
    expect(quitEvent.defaultPrevented).toBe(true)
    expect(commands.at(-1)).toEqual({ action: 'cancel', version: undefined })

    emitNative('cancelled')
    await tick()
    expect(mocks.app.quit).toHaveBeenCalledOnce()
  })

  it('keeps Windows x64 electron-updater and HTML details confirmation path intact', async () => {
    setProcessEnv('win32', 'x64')
    const { registerUpdates } = await import('../updates')
    const sender = {
      mainFrame: { url: 'file:///app/index.html' },
      send: vi.fn()
    }
    const win = {
      webContents: sender,
      isDestroyed: () => false
    } as unknown as import('electron').BrowserWindow

    const save = vi.fn(async () => {})
    registerUpdates({
      windows: () => [win],
      busy: () => false,
      save,
      resume: () => {},
      canInstall: () => true
    })

    await tick()
    expect(mocks.native.initialize).not.toHaveBeenCalled()
    expect(mocks.autoUpdater.autoDownload).toBe(false)
    expect(mocks.autoUpdater.autoInstallOnAppQuit).toBe(false)
    expect(mocks.autoUpdater.checkForUpdates).toHaveBeenCalledOnce()

    mocks.autoUpdater.emit('update-available', {
      version: '90.0.2',
      releaseNotes: 'win notes',
      releaseDate: '2026-12-04T00:00:00Z'
    })
    await tick()

    mocks.autoUpdater.downloadUpdate.mockImplementationOnce(async () => {
      mocks.autoUpdater.emit('update-downloaded', { version: '90.0.2' })
    })
    mocks.showUpdateDetails.mockResolvedValueOnce({ version: '90.0.2', action: 'download' })
    const detailsHandler = mocks.handlers.get('updates:show-details')!
    await detailsHandler({ sender, senderFrame: sender.mainFrame })

    expect(mocks.showUpdateDetails).toHaveBeenCalledOnce()
    expect(mocks.autoUpdater.downloadUpdate).toHaveBeenCalledOnce()
    expect(mocks.showMessageBox).toHaveBeenCalledOnce()
    expect(save).toHaveBeenCalledOnce()
    expect(mocks.autoUpdater.quitAndInstall).toHaveBeenCalledWith(false, true)
  })
})
