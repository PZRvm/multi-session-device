import { BrowserWindow, ipcMain } from 'electron'
import { join } from 'path'
import { is } from '@electron-toolkit/utils'
import { IPC_CHANNELS } from '@shared/ipc-channels'
import { appIcon } from '../app-icon'
import { themeWindowBackground } from '../theme'
import { getMainWindow } from './index'
import { msg } from '../locale'
import { rendererDevUrl } from '../rendererUrl'
import { followLocaleTitle } from './localeTitle'
import { createWindowSession, type WindowSession } from './session'

let reportSession: WindowSession | null = null

/** 当前对账详情窗（无 / 已销毁 = null）——devices 域 sender 白名单用 */
export function getReportWindow(): BrowserWindow | null {
  const window = reportSession?.window
  return window !== null && window !== undefined && !window.isDestroyed() ? window : null
}

export function closeReportWindow(): void {
  const window = reportSession?.window
  if (window && !window.isDestroyed()) window.close()
}

/** 对账详情窗（plan 2026-10-12-reconcile-report-panel 子窗口方案）：单例、已开聚焦 */
export function openReportWindow(): Promise<void> {
  const current = reportSession
  if (current && !current.window?.isDestroyed()) {
    if (current.ready) current.window?.focus()
    return current.result
  }

  const machine = createWindowSession({
    isCurrent: () => reportSession === machine.session,
    release: () => {
      if (reportSession === machine.session) reportSession = null
    },
    failMessage: (cause) =>
      msg('loadReportWindowFailed', {
        detail: cause instanceof Error ? cause.message : String(cause)
      }),
    healAfterReady: true
  })
  reportSession = machine.session

  try {
    const window = new BrowserWindow({
      width: 620,
      height: 520,
      minWidth: 480,
      minHeight: 380,
      show: false,
      backgroundColor: themeWindowBackground(),
      title: msg('reportWindowTitle'),
      icon: appIcon,
      // darwin 原生三灯（hiddenInset 同设置窗度量）；最小化禁用黄灯灰置，全屏可用绿灯有效
      ...(process.platform === 'darwin'
        ? { titleBarStyle: 'hiddenInset' as const, trafficLightPosition: { x: 14, y: 12 } }
        : {}),
      resizable: true,
      minimizable: false,
      // 全屏可用——绿灯保持有效态；最小化禁用黄灯灰置（mac 原生无法单灯隐藏）
      fullscreenable: true,
      autoHideMenuBar: true,
      webPreferences: { preload: join(__dirname, '../preload/index.js'), sandbox: true }
    })
    followLocaleTitle(window, 'reportWindowTitle')
    machine.attach(window)
    const load =
      is.dev && process.env['ELECTRON_RENDERER_URL']
        ? window.loadURL(rendererDevUrl('report.html'))
        : window.loadFile(join(__dirname, '../renderer/report.html'))
    void load.catch(machine.fail)
  } catch (error) {
    machine.fail(error)
  }
  return machine.result
}

export function registerReportIpc(): void {
  ipcMain.handle(IPC_CHANNELS.reportWindowOpen, (event): Promise<void> => {
    // 主窗与摘要通知所在的主窗 webContents 发起；其他窗拒绝
    if (getMainWindow()?.webContents !== event.sender) {
      throw new Error(`${IPC_CHANNELS.reportWindowOpen}: ${msg('settingsMainOnlySuffix')}`)
    }
    return openReportWindow()
  })
}
