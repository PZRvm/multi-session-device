import { BrowserWindow, app, ipcMain, shell } from 'electron'
import { join } from 'path'
import { is } from '@electron-toolkit/utils'
import { IPC_CHANNELS } from '@shared/ipc-channels'
import type { AboutInfo } from '@shared/types'
import { appIcon } from '../app-icon'
import { registerWindowTitleBar, themeWindowBackground, themeWindowTitleBarOverlay } from '../theme'
import { getMainWindow } from './index'
import { msg } from '../locale'
import { rendererDevUrl } from '../rendererUrl'
import { followLocaleTitle } from './localeTitle'
import { createWindowSession, type WindowSession } from './session'

let settingsSession: WindowSession | null = null

export function closeSettingsWindow(): void {
  const window = settingsSession?.window
  if (window && !window.isDestroyed()) window.close()
}

/** 设置窗 sender 判定（SDK 来源域等仅设置窗可调的通道守卫；沿 wizardOwns 先例） */
export function settingsOwns(sender: Electron.WebContents): boolean {
  const window = settingsSession?.window
  return (
    window !== null &&
    window !== undefined &&
    !window.isDestroyed() &&
    window.webContents === sender
  )
}

export function openSettingsWindow(): Promise<void> {
  const current = settingsSession
  if (current && !current.window?.isDestroyed()) {
    if (current.ready && current.window) {
      if (current.window.isMinimized()) current.window.restore()
      current.window.focus()
    }
    return current.result
  }

  const machine = createWindowSession({
    isCurrent: () => settingsSession === machine.session,
    release: () => {
      if (settingsSession === machine.session) settingsSession = null
    },
    failMessage: (cause) =>
      msg('loadSettingsFailed', {
        detail: cause instanceof Error ? cause.message : String(cause)
      }),
    healAfterReady: true
  })
  settingsSession = machine.session

  try {
    const window = new BrowserWindow({
      width: 760,
      height: 560,
      minWidth: 640,
      minHeight: 460,
      show: false,
      backgroundColor: themeWindowBackground(),
      title: msg('settingsWindowTitle'),
      icon: appIcon,
      // darwin 用原生三灯（向导窗同款 hiddenInset 度量；对齐姊妹仓库设置窗模式）：
      // 灯归系统自管且无逐灯隐藏 API，最小化/全屏能力禁用后黄/绿为无效按钮，仅红灯关窗
      ...(process.platform === 'darwin'
        ? { titleBarStyle: 'hiddenInset' as const, trafficLightPosition: { x: 14, y: 12 } }
        : process.platform === 'win32'
          ? {
              titleBarStyle: 'hidden' as const,
              titleBarOverlay: themeWindowTitleBarOverlay(),
              maximizable: true
            }
          : {}),
      resizable: true,
      minimizable: process.platform === 'win32',
      fullscreenable: false,
      autoHideMenuBar: true,
      webPreferences: { preload: join(__dirname, '../preload/index.js'), sandbox: true }
    })
    if (process.platform === 'win32') registerWindowTitleBar(window)
    followLocaleTitle(window, 'settingsWindowTitle')
    machine.attach(window)
    const load =
      is.dev && process.env['ELECTRON_RENDERER_URL']
        ? window.loadURL(rendererDevUrl('settings.html'))
        : window.loadFile(join(__dirname, '../renderer/settings.html'))
    void load.catch(machine.fail)
  } catch (error) {
    machine.fail(error)
  }
  return machine.result
}

export function registerSettingsIpc(): void {
  ipcMain.handle(IPC_CHANNELS.settingsOpen, (event): Promise<void> => {
    if (getMainWindow()?.webContents !== event.sender) {
      throw new Error(`${IPC_CHANNELS.settingsOpen}: ${msg('settingsMainOnlySuffix')}`)
    }
    return openSettingsWindow()
  })

  // 关于页真值（版本三件套 + 数据目录）：静态快照，拉一次即够；仅设置窗可调
  ipcMain.handle(IPC_CHANNELS.aboutGet, (event): AboutInfo => {
    if (!settingsOwns(event.sender)) {
      throw new Error(`${IPC_CHANNELS.aboutGet}${msg('settingsCallerNotAllowed')}`)
    }
    return {
      appVersion: app.getVersion(),
      electronVersion: process.versions.electron ?? null,
      chromiumVersion: process.versions.chrome ?? null,
      dataDirectory: app.getPath('userData')
    }
  })

  // 打开数据目录：路径由 main 单源（userData），无载荷可伪造；openPath 失败是
  // 用户可重试的轻操作，不回传 renderer，两种失败形态（resolve 错误串 / reject）
  // 都控制台留痕；两参 then 让链上任何一环都不产生 unhandled rejection
  ipcMain.handle(IPC_CHANNELS.aboutOpenDataDirectory, (event): void => {
    if (!settingsOwns(event.sender)) {
      throw new Error(`${IPC_CHANNELS.aboutOpenDataDirectory}${msg('settingsCallerNotAllowed')}`)
    }
    void shell.openPath(app.getPath('userData')).then(
      (failure) => {
        if (failure) console.warn(`[settings] openPath(userData): ${failure}`)
      },
      (error: unknown) => {
        console.warn(`[settings] openPath(userData): ${String(error)}`)
      }
    )
  })
}
