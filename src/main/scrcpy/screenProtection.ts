import { runAdb } from './proc'
import type { ActiveView, ManagerContext, StreamSession } from './types'

const POLL_DELAY_MS = 1_500
const POLL_TIMEOUT_MS = 1_500
// scrcpy's SurfaceControl fallback can capture some secure windows before Android 12.
const INSPECT_WINDOWS =
  'if [ "$(getprop ro.build.version.sdk)" -ge 31 ] 2>/dev/null; then dumpsys -t 1 window; fi'

export function hasProtectedContent(dump: string): boolean {
  const [, windows] = dump.split(/^WINDOW MANAGER WINDOWS\b/m, 2)
  if (!windows) return false

  const primaryDisplay = dump
    .split(/^[ \t]*Display: mDisplayId=/m)
    .slice(1)
    .find((display) => /^0\b/.test(display))
  const focus = primaryDisplay?.match(/^[ \t]*mCurrentFocus=Window\{(\S+)/m)?.[1]

  const entries = windows.split(/^WINDOW MANAGER\b/m, 1)[0]
  return entries
    .split(/^[ \t]*Window #\d+ Window\{/m)
    .slice(1)
    .some((window) => {
      if (!/^[ \t]*mDisplayId=0\b/m.test(window)) return false
      if (!/^[ \t]*isVisible=true\b/m.test(window)) return false
      const token = window.match(/^\S+/)?.[0]
      const focused = focus !== undefined && token === focus
      if (!focused && !/\bty=INPUT_METHOD(?:_DIALOG)?\b/.test(window)) return false
      const flags = window.match(/\bfl=([^\r\n}]*)/)?.[1].trim()
      if (!flags) return false
      const hex = flags.match(/^(?:#|0x)([\da-f]+)$/i)
      return hex ? (parseInt(hex[1], 16) & 0x2000) !== 0 : /\bSECURE\b/.test(flags)
    })
}

type Binding = { view: ActiveView; session: StreamSession }

/** One read at a time, including across view changes. Window metadata stays in main. */
export function createScreenProtectionMonitor(getContext: () => ManagerContext): () => void {
  let binding: Binding | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let reading = false

  const activeBinding = (): Binding | null => {
    const ctx = getContext()
    const view = ctx.active
    const session = view && ctx.sessions.get(view.deviceId)
    return view &&
      session?.external &&
      session.state === 'ready' &&
      !session.abort.signal.aborted &&
      ctx.mainWindowWebContents()
      ? { view, session }
      : null
  }

  const read = async (): Promise<void> => {
    const request = binding
    if (!request) return
    const ctx = getContext()
    const { session } = request
    reading = true
    let protectedContent = false
    try {
      const result = await (ctx.deps.runAdb ?? runAdb)(
        ctx.deps.adbPath(),
        ['-s', session.serial, 'shell', INSPECT_WINDOWS],
        POLL_TIMEOUT_MS
      )
      protectedContent = result.code === 0 && hasProtectedContent(result.stdout)
    } catch {
      // ADB can disconnect or be reserved for recovery while the view is open.
    } finally {
      reading = false
    }

    if (binding !== request) {
      if (binding) void read()
      return
    }
    if (!activeBinding()) {
      refresh()
      return
    }
    if (session.protectedContent !== protectedContent) {
      session.protectedContent = protectedContent
      ctx.sendState(session)
    }
    timer = setTimeout(() => void read(), POLL_DELAY_MS)
  }

  const refresh = (): void => {
    const next = activeBinding()
    if (next?.view === binding?.view && next?.session === binding?.session) return
    if (binding) binding.session.protectedContent = false
    clearTimeout(timer)
    binding = next
    if (binding && !reading) void read()
  }

  return refresh
}
