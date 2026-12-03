import { describe, expect, it } from 'vitest'
import { hasProtectedContent } from '../screenProtection'

interface WindowSample {
  token: string
  type?: string
  flags?: string
  displayId?: number
  visible?: boolean
}

const windowDump = (focus: string, windows: WindowSample[]): string => `
WINDOW MANAGER DISPLAY CONTENTS (dumpsys window displays)
  Display: mDisplayId=0 rootTasks=7
    mCurrentFocus=Window{${focus} u0 Focused}
  Display: mDisplayId=2 rootTasks=1
    mCurrentFocus=Window{secondary u0 OtherDisplay}
WINDOW MANAGER WINDOWS (dumpsys window windows)
${windows
  .map(
    ({ token, type = 'BASE_APPLICATION', flags = '', displayId = 0, visible = true }, index) => `
  Window #${index} Window{${token} u0 Window}:
    mDisplayId=${displayId} rootTaskId=1
    mAttrs={(0,0)(fillxfill) ty=${type}
      fl=${flags || 'LAYOUT_IN_SCREEN'}
      pfl=NO_MOVE_ANIMATION}
    mHasSurface=${visible} isReadyForDisplay()=${visible}
    isOnScreen=${visible}
    isVisible=${visible}`
  )
  .join('\n')}
WINDOW MANAGER TRACE (dumpsys window trace)
`

describe('Android window protection', () => {
  it('recognizes the visible focused window, including numeric flags', () => {
    expect(
      hasProtectedContent(windowDump('lockscreen', [{ token: 'lockscreen', flags: 'SECURE' }]))
    ).toBe(true)
    expect(hasProtectedContent(windowDump('app', [{ token: 'app', flags: '#2100' }]))).toBe(true)
  })

  it('recognizes visible secure IME even when the app itself is not secure', () => {
    expect(
      hasProtectedContent(
        windowDump('app', [
          { token: 'app' },
          { token: 'ime', type: 'INPUT_METHOD', flags: 'SECURE' }
        ])
      )
    ).toBe(true)
  })

  it('ignores hidden keyboards, unfocused apps, other displays and private flags', () => {
    expect(
      hasProtectedContent(
        windowDump('app', [
          { token: 'app', flags: 'OTHER_SECURE_FLAG' },
          { token: 'ime', type: 'INPUT_METHOD', flags: 'SECURE', visible: false },
          { token: 'background', flags: 'SECURE' },
          { token: 'secondary', flags: 'SECURE', displayId: 2 },
          { token: 'ime2', type: 'INPUT_METHOD', flags: 'SECURE', displayId: 2 }
        ])
      )
    ).toBe(false)
  })

  it('returns false for ordinary, unrecognized or incomplete window dumps', () => {
    expect(hasProtectedContent(windowDump('app', [{ token: 'app' }]))).toBe(false)
    expect(hasProtectedContent('Permission Denial: cannot dump WindowManager')).toBe(false)
    expect(hasProtectedContent('mCurrentFocus=Window{app u0 App} fl=SECURE')).toBe(false)
  })
})
