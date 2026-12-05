import { handleUpdateMutation } from '../updatePreparation'
import { BrowserWindow, ipcMain } from 'electron'
import { IPC_CHANNELS } from '@shared/ipc-channels'
import {
  ERRORS_COPY,
  format,
  isSettingsLocale,
  type ErrorsCopy,
  type SettingsLocale
} from '@shared/i18n'
import { getLocaleState, loadLocaleState, persistLocaleState, updateLocaleState } from './store'

/** 主进程可见文案取词：按当前内存 locale 格式化 errors 域模板（boot 前调用 = zh-CN 缺省）。
 *  外部工具原样输出（adb/emulator stderr）不走这里——前缀可译、正文保留 */
export const msg = (key: keyof ErrorsCopy, params?: Record<string, string | number>): string =>
  format(ERRORS_COPY[getLocaleState()][key], params)

/** boot 恢复（建窗前调用）：读 locale.json → 内存态。无建窗参数依赖（对比主题的
 *  nativeTheme 与底色），但先于建窗保证主进程首条可见文案即正确语言 */
export async function restoreLocale(): Promise<void> {
  await loadLocaleState()
}

type LocaleListener = (locale: SettingsLocale) => void

// 主进程内跟随语言变化的消费方（应用菜单这类要主动重建的原生界面）。渲染进程另走
// broadcastLocaleChange；boot 恢复不触发——消费方在恢复之后装第一次
const listeners = new Set<LocaleListener>()

/** 登记语言变更监听（locale:set 更新内存态后同步触发）；返回解绑函数 */
export function onLocaleChange(listener: LocaleListener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** 同步通知主进程内的消费方。某个监听器出错只打日志：后面的监听器、各窗广播与落盘照常——
 *  内存态此时已经更新，不能因为一处原生界面重建失败就让整次切换半途而废 */
function notifyLocaleChange(): void {
  const locale = getLocaleState()
  for (const listener of listeners) {
    try {
      listener(locale)
    } catch (error) {
      console.error('[locale]', error)
    }
  }
}

/** 语言变更推送：各窗 store 直写跟随（沿 theme:changed 先例）。含发起窗（直写幂等） */
function broadcastLocaleChange(): void {
  const payload = { locale: getLocaleState() }
  for (const window of BrowserWindow.getAllWindows()) {
    window.webContents.send(IPC_CHANNELS.localeChanged, payload)
  }
}

export function registerLocaleIpc(): void {
  // sync 通道不可用 handle：on + returnValue。应答全内存、无磁盘 IO——preload 加载时
  // sendSync 取初值（沿 theme 先例）
  ipcMain.on(IPC_CHANNELS.localeGetSync, (event) => {
    event.returnValue = { locale: getLocaleState() }
  })

  handleUpdateMutation(IPC_CHANNELS.localeSet, async (_event, locale: unknown): Promise<void> => {
    if (!isSettingsLocale(locale))
      throw new Error(`${IPC_CHANNELS.localeSet}: ${msg('invalidLocaleSuffix')}`)
    updateLocaleState(locale)
    notifyLocaleChange()
    broadcastLocaleChange()
    // 落盘失败 → invoke reject（renderer 侧记录）：内存已更新，降级为本次会话生效
    await persistLocaleState()
  })
}
