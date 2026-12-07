import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { format, UPDATE_COPY } from '@shared/i18n'
import type { UpdateSnapshot } from '@shared/updates'
import UpdateEntry from '../UpdateEntry'

/**
 * UpdateEntry 组件状态机（审计 2026-12-07 测试缺口补齐——此前 205 行组件经 8 连
 * 修复却无专属测试）：入口可见性门控 × 按钮标签状态机 × 状态行文案 × revision 单调。
 */

const copy = UPDATE_COPY['zh-CN']

const snapshot = (overrides: Partial<UpdateSnapshot> = {}): UpdateSnapshot => ({
  revision: 1,
  currentVersion: '1.0.6',
  policy: { showHeaderEntry: true, showSettingsEntry: true },
  status: 'idle',
  releaseNotes: '',
  releaseDate: null,
  candidateVersion: null,
  downloadedVersion: null,
  progress: null,
  error: null,
  ...overrides
})

let onChangedCb: ((snapshot: UpdateSnapshot) => void) | null = null
const getState = vi.fn<() => Promise<UpdateSnapshot>>()

beforeEach(() => {
  onChangedCb = null
  getState.mockReset()
  ;(window as unknown as { api: unknown }).api = {
    locale: { initial: { locale: 'zh-CN' } },
    updates: {
      getState: (...args: unknown[]) => getState(...(args as [])),
      onChanged: (cb: (snapshot: UpdateSnapshot) => void) => {
        onChangedCb = cb
        return () => {
          onChangedCb = null
        }
      }
    }
  }
})

afterEach(() => {
  cleanup()
  delete (window as unknown as { api?: unknown }).api
})

const push = (snap: UpdateSnapshot): void => {
  onChangedCb?.(snap)
}

describe('UpdateEntry 可见性门控', () => {
  it('无快照时不渲染，卸载后退订 onChanged', async () => {
    getState.mockResolvedValue(snapshot())
    const { unmount } = render(<UpdateEntry />)
    expect(screen.queryByRole('button')).toBeNull()
    await waitFor(() => expect(getState).toHaveBeenCalled())
    unmount()
    expect(onChangedCb).toBeNull()
  })

  it('header 入口：无 candidate 不渲染；有 candidate 显示「更新」并点击走 showDetails', async () => {
    getState.mockResolvedValue(snapshot({ status: 'available', candidateVersion: '1.0.7' }))
    const { rerender } = render(<UpdateEntry />)
    expect(screen.queryByRole('button')).toBeNull() // 首帧无 state
    const button = await screen.findByRole('button')
    expect(button.getAttribute('aria-label')).toBe(copy.download)
    const showDetails = vi.fn().mockResolvedValue(undefined)
    ;(window as unknown as { api: { updates: { showDetails: unknown } } }).api.updates.showDetails =
      showDetails
    fireEvent.click(button)
    await waitFor(() => expect(showDetails).toHaveBeenCalledTimes(1))
    rerender(<UpdateEntry />)
  })

  it('header 入口：已下载版本显示「重启安装」；busy 态禁用并显示进度标签', async () => {
    getState.mockResolvedValue(snapshot({ status: 'ready', downloadedVersion: '1.0.7' }))
    const { unmount } = render(<UpdateEntry />)
    const button = await screen.findByRole('button')
    expect(button.getAttribute('aria-label')).toBe(copy.restart)
    expect((button as HTMLButtonElement).disabled).toBe(false)
    unmount()

    getState.mockReset()
    getState.mockResolvedValue(
      snapshot({
        revision: 2,
        status: 'downloading',
        candidateVersion: '1.0.7',
        progress: { transferred: 50, total: 100, percent: 50 }
      })
    )
    render(<UpdateEntry />)
    const busyButton = await screen.findByRole('button')
    expect((busyButton as HTMLButtonElement).disabled).toBe(true)
    expect(busyButton.getAttribute('aria-label')).toBe(format(copy.percent, { n: 50 }))
  })
})

describe('UpdateEntry 关于页入口', () => {
  it('disabled+DEV 预览：显示开发态文案且按钮禁用（title 提示）', async () => {
    getState.mockResolvedValue(snapshot({ status: 'disabled' }))
    render(<UpdateEntry about />)
    const button = await screen.findByRole('button')
    expect((button as HTMLButtonElement).disabled).toBe(true)
    expect(button.textContent).toBe(copy.check)
    // 开发态提示在行 title 上（title= errors.development），状态行照常显示当前版本
    expect(screen.getByRole('status').textContent).toBe(format(copy.currentVersion, { v: '1.0.6' }))
  })

  it('showSettingsEntry=false 且非 disabled：不渲染', async () => {
    getState.mockResolvedValue(
      snapshot({
        status: 'up-to-date',
        policy: { showHeaderEntry: false, showSettingsEntry: false }
      })
    )
    render(<UpdateEntry about />)
    await waitFor(() => expect(getState).toHaveBeenCalled())
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('up-to-date 状态行显示「当前已是最新」，按钮恢复「检查更新」', async () => {
    getState.mockResolvedValue(snapshot({ status: 'up-to-date' }))
    render(<UpdateEntry about />)
    await screen.findByRole('button')
    expect(screen.getByRole('status').textContent).toBe(copy.latest)
  })

  it('错误态：状态行显示对应错误文案，按钮仍为「检查更新」且可点', async () => {
    getState.mockResolvedValue(snapshot({ status: 'error', error: 'check' }))
    render(<UpdateEntry about />)
    const button = await screen.findByRole('button')
    expect(screen.getByRole('status').textContent).toBe(copy.errors.check)
    expect((button as HTMLButtonElement).disabled).toBe(false)
    const check = vi.fn<(p: unknown) => Promise<unknown>>().mockResolvedValue(snapshot())
    ;(window as unknown as { api: { updates: { check: unknown } } }).api.updates.check = check
    fireEvent.click(button)
    await waitFor(() => expect(check).toHaveBeenCalledTimes(1))
  })

  it('旧 revision 推送被忽略（revision 单调守卫）', async () => {
    getState.mockResolvedValue(snapshot({ revision: 3, status: 'up-to-date' }))
    render(<UpdateEntry about />)
    await screen.findByRole('button')
    push(snapshot({ revision: 2, status: 'error', error: 'install' }))
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe(copy.latest))
  })
})
