import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

/**
 * 画像外观索引的指纹缓存（审计 2026-12-07 实施项）：
 * 同指纹 + TTL 内复用内存索引，不再每次全量重读 sdklib JAR。
 * 语义对齐 profilesCached：指纹变化自动失效，TTL 只兜底坏结果。
 */

const seed = vi.hoisted(() => ({ current: 0 }))

vi.mock('electron', () => ({
  app: { getPath: vi.fn(() => '/tmp/msd-env-test-userData') }
}))

vi.mock('../../emulator/profileMetadata', () => ({
  jarFingerprint: vi.fn(async () => `fp-${seed.current}`),
  loadFrameKindIndex: vi.fn(async (root: string) => ({
    lookup: (profileId: string) => (profileId === 'pixelform' ? 'phone' : 'generic'),
    entries: 1,
    root
  })),
  sdklibJarPathFor: vi.fn((root: string) => `${root}/lib/sdklib.core.jar`)
}))

vi.mock('../../emulator/sdkSource', () => ({
  resolveSdkRoot: vi.fn(() => '/sdk/current')
}))

vi.mock('../../emulator/adb', () => ({
  candidateAdbPaths: vi.fn(() => []),
  listAdbSerials: vi.fn(),
  resolveAdbExecutable: vi.fn(),
  scrubAdbEnv: vi.fn((env: NodeJS.ProcessEnv) => env)
}))

vi.mock('../../emulator/catalog', () => ({
  splitPackageName: vi.fn(() => null)
}))

vi.mock('../../emulator/skins', () => ({
  importedSkinsRoot: vi.fn(() => '/skins')
}))

import { ensureFrameIndex } from '../environment'
import { loadFrameKindIndex } from '../../emulator/profileMetadata'

describe('ensureFrameIndex 指纹缓存', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    seed.current += 1
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('缓存命中：同指纹 TTL 内二次调用不重读 JAR', async () => {
    await ensureFrameIndex()
    await ensureFrameIndex()
    expect(loadFrameKindIndex).toHaveBeenCalledTimes(1)
  })

  it('指纹变化（SDK 更新）自动重建', async () => {
    await ensureFrameIndex()
    seed.current += 1
    await ensureFrameIndex()
    expect(loadFrameKindIndex).toHaveBeenCalledTimes(2)
  })

  it('TTL 过期重建（坏结果最坏驻留 5 分钟）', async () => {
    await ensureFrameIndex()
    vi.mocked(loadFrameKindIndex).mockClear()
    vi.setSystemTime(Date.now() + 300_001)
    await ensureFrameIndex()
    expect(loadFrameKindIndex).toHaveBeenCalledTimes(1)
  })

  it('frameKindOf 未加载时 undefined（独立模块实例）', async () => {
    vi.resetModules()
    const fresh = await import('../environment')
    expect(fresh.frameKindOf('pixelform')).toBeUndefined()
    await fresh.ensureFrameIndex()
    expect(fresh.frameKindOf('pixelform') as string).toBe('phone')
  })
})
