// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { rendererDevUrl } from '../rendererUrl'

afterEach(() => vi.unstubAllEnvs())

describe('rendererDevUrl', () => {
  it.each(['index.html', 'settings.html', 'screenshot-editor.html'])(
    'electron-vite 写入的形态：<dev>/%s',
    (page) => {
      vi.stubEnv('ELECTRON_RENDERER_URL', 'http://localhost:1234')
      expect(rendererDevUrl(page)).toBe(`http://localhost:1234/${page}`)
    }
  )

  it('环境变量带尾斜杠：得到规范地址，不出现双斜杠', () => {
    vi.stubEnv('ELECTRON_RENDERER_URL', 'http://localhost:1234/')
    expect(rendererDevUrl('index.html')).toBe('http://localhost:1234/index.html')
  })

  it('未设置时直接抛错（调用方先判断 dev 分支）', () => {
    vi.stubEnv('ELECTRON_RENDERER_URL', '')
    expect(() => rendererDevUrl('index.html')).toThrow('ELECTRON_RENDERER_URL')
  })
})
