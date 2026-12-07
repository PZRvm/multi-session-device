import { describe, it, expect, vi, beforeEach } from 'vitest'

/**
 * profilesCached 的 userHome 口径（审计 2026-12-07 top4）：
 * android-user 恒定应用数据目录——共享态不落共享根，与 create/edit 直查同口径。
 */

vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: vi.fn(() => []) },
  ipcMain: { handle: vi.fn(), on: vi.fn() },
  dialog: { showMessageBox: vi.fn() }
}))
vi.mock('../../app-icon', () => ({ appIcon: {} }))
vi.mock('../../window/wizard', () => ({ wizardOwns: vi.fn(() => false) }))
vi.mock('../../window/settings', () => ({ settingsOwns: vi.fn(() => false) }))
vi.mock('../../locale', () => ({ msg: vi.fn((key: string) => key) }))
vi.mock('../sdkSource', () => ({
  isSharedReadOnly: vi.fn(() => false),
  javaBinFor: vi.fn(() => 'java'),
  javaHomeFor: vi.fn(() => '/jre'),
  resolveSdkRoot: vi.fn(() => '/sdk')
}))
vi.mock('../androidUserHome', () => ({
  androidUserHomeFor: vi.fn(() => '/user-data/android-user')
}))
vi.mock('../profiles', () => ({
  avdmanagerPathFor: vi.fn(() => '/avdmanager'),
  listDeviceProfiles: vi.fn(async () => [])
}))

import { profilesCached } from '../sdkIpcShared'
import { listDeviceProfiles } from '../profiles'

describe('profilesCached（userHome 口径 + 缓存）', () => {
  beforeEach(() => {
    vi.mocked(listDeviceProfiles).mockClear()
  })

  it('直查携带 userHome=应用数据 android-user（共享态不落共享根）', async () => {
    await profilesCached('/sdk')
    expect(listDeviceProfiles).toHaveBeenCalledWith(
      expect.objectContaining({ userHome: '/user-data/android-user' })
    )
  })

  it('缓存命中：TTL 内二次调用不重跑 avdmanager', async () => {
    await profilesCached('/sdk2')
    await profilesCached('/sdk2')
    expect(listDeviceProfiles).toHaveBeenCalledTimes(1)
  })
})
