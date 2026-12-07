import type { BrowserWindow } from 'electron'
import { msg } from '../locale'

/**
 * 子窗加载会话的公共脚手架（审计 2026-12-07 重构候选 D2-2）：此前
 * settings/report/wizard/screenshotEditor/logcat 五份近乎逐字重复的
 * resolve/reject/settle/fail/15s 超时/did-fail-load/render-process-gone 状态机
 * 收敛到单一工厂。差异点走配置：失败文案、就绪后崩溃是否自愈、ready 钩子。
 * wireless.ts 是更简的第四变体，不并入。
 */

export interface WindowSession {
  /** 建窗后由 attach 回填；模块的复用/守卫分支只读 */
  window: BrowserWindow | null
  ready: boolean
  settled: boolean
  result: Promise<void>
}

export interface WindowSessionOptions {
  /** 事件时刻的身份核验（模块槽位比较：单例 `===` / Map get） */
  isCurrent: () => boolean
  /** 槽位释放（单例置空 / Map 删除 + 附加回调） */
  release: () => void
  /** 加载失败文案（cause 的 message 作 detail） */
  failMessage: (cause: unknown) => string
  /** 就绪后崩溃自愈：释放并销毁残窗，下次 open 重建（settings/report/editor；
   *  issue 2026-10-10-settings-window-crash-reopen：死窗残留单例会让再点只聚焦
   *  残窗）；缺省一律按加载失败收口（wizard/logcat 现状） */
  healAfterReady?: boolean
  /** ready-to-show 中 settle 之前的模块挂钩（logcat 解除主窗宽钳制） */
  onReady?: (window: BrowserWindow) => void
}

export interface WindowSessionMachine {
  session: WindowSession
  /** 建窗后调用：接标题拦截/关窗/就绪/弹窗拦截/加载失败/崩溃与 15s 超时 */
  attach(window: BrowserWindow): void
  /** 构造异常与 load().catch 的收口 */
  fail(cause: unknown): void
  /** 与 session.result 同一 Promise（模块 open() 的返回值） */
  result: Promise<void>
}

export function createWindowSession(options: WindowSessionOptions): WindowSessionMachine {
  let resolve!: () => void
  let reject!: (error: Error) => void
  const session: WindowSession = {
    window: null,
    ready: false,
    settled: false,
    result: new Promise<void>((done, failed) => {
      resolve = done
      reject = failed
    })
  }
  let timeout: ReturnType<typeof setTimeout> | undefined
  const settle = (error?: Error): void => {
    if (session.settled) return
    session.settled = true
    if (timeout !== undefined) clearTimeout(timeout)
    if (error) reject(error)
    else resolve()
  }
  const fail = (cause: unknown): void => {
    if (session.settled) return
    settle(new Error(options.failMessage(cause)))
    options.release()
    if (session.window && !session.window.isDestroyed()) session.window.destroy()
  }
  const attach = (window: BrowserWindow): void => {
    session.window = window
    window.on('page-title-updated', (event) => event.preventDefault())
    window.on('closed', () => {
      settle()
      options.release()
    })
    window.once('ready-to-show', () => {
      if (!options.isCurrent() || session.settled || window.isDestroyed()) return
      session.ready = true
      options.onReady?.(window)
      settle()
      window.show()
      window.focus()
    })
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    window.webContents.on('did-fail-load', (_event, code, description, _url, isMainFrame) => {
      if (isMainFrame) fail(new Error(`${description}（${code}）`))
    })
    window.webContents.on('render-process-gone', (_event, details) => {
      if (options.healAfterReady === true && (session.ready || session.settled)) {
        options.release()
        if (!window.isDestroyed()) window.destroy()
        return
      }
      fail(new Error(msg('wizardRendererExit', { reason: details.reason })))
    })
    timeout = setTimeout(() => fail(new Error(msg('wizardLoadTimeout'))), 15_000)
  }
  return { session, attach, fail, result: session.result }
}
