import type { BrowserWindow } from 'electron'
import type { ErrorsCopy } from '@shared/i18n'
import { msg, onLocaleChange } from '../locale'

/** 让窗口的原生标题跟随界面语言：建窗时传入的 title 只管第一帧，之后每次 locale:set 重新取词。
 *  调用方要拦截 page-title-updated，页面的标题才不会盖回来。窗口关闭时解绑 */
export function followLocaleTitle(window: BrowserWindow, key: keyof ErrorsCopy): void {
  const unbind = onLocaleChange(() => {
    if (!window.isDestroyed()) window.setTitle(msg(key))
  })
  window.once('closed', unbind)
}
