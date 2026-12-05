// @vitest-environment node
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { rendererDevUrl } from '../../rendererUrl'
import { isTrustedUpdatePage } from '../details'

vi.mock('electron', () => ({ BrowserWindow: class {}, nativeTheme: {} }))
vi.mock('../../theme/store', () => ({ getThemeState: () => ({}) }))

// 窗口模块用 join(__dirname, '../renderer', page) 加载页面，打包后它们的 __dirname 都是 out/main。
// 这里按窗口模块所在的目录算出同一个地址——守卫必须接受窗口实际加载的页面
const WINDOW_MODULE_DIR = join(__dirname, '..', '..', 'window')
const loadedByWindows = (page: string): string =>
  pathToFileURL(join(WINDOW_MODULE_DIR, '..', 'renderer', page)).href

describe('isTrustedUpdatePage（updates 通道的调用方校验）', () => {
  afterEach(() => vi.unstubAllEnvs())

  describe('dev：ELECTRON_RENDERER_URL 已设置', () => {
    beforeEach(() => vi.stubEnv('ELECTRON_RENDERER_URL', 'http://localhost:1234'))

    it.each(['index.html', 'settings.html'])('接受主窗与设置窗的 %s', (page) => {
      expect(isTrustedUpdatePage(`http://localhost:1234/${page}`)).toBe(true)
    })

    it.each([
      ['dev server 的根路径', 'http://localhost:1234/'],
      ['多一个斜杠', 'http://localhost:1234//index.html'],
      ['带查询串', 'http://localhost:1234/index.html?from=menu'],
      ['带哈希', 'http://localhost:1234/index.html#top'],
      ['子目录里的同名页面', 'http://localhost:1234/sub/index.html'],
      ['页面名大小写不同', 'http://localhost:1234/Index.html'],
      ['异源的同名页面', 'https://evil.example/index.html'],
      ['主机名前缀伪装', 'http://localhost:1234.evil.example/index.html'],
      ['端口不符', 'http://localhost:1235/index.html'],
      ['同源的其他页面', 'http://localhost:1234/logcat.html'],
      ['about:blank', 'about:blank'],
      ['空串', '']
    ])('拒绝：%s', (_name, url) => {
      expect(isTrustedUpdatePage(url)).toBe(false)
    })

    it('接受窗口加载用的 rendererDevUrl 产出——两边是同一个式子', () => {
      for (const page of ['index.html', 'settings.html']) {
        expect(isTrustedUpdatePage(rendererDevUrl(page))).toBe(true)
      }
    })
  })

  describe('环境变量带尾斜杠', () => {
    beforeEach(() => vi.stubEnv('ELECTRON_RENDERER_URL', 'http://localhost:1234/'))

    it('接受规范地址，拒绝字符串拼接会产生的双斜杠地址', () => {
      expect(isTrustedUpdatePage('http://localhost:1234/index.html')).toBe(true)
      expect(isTrustedUpdatePage('http://localhost:1234//index.html')).toBe(false)
      expect(isTrustedUpdatePage(rendererDevUrl('index.html'))).toBe(true)
    })
  })

  describe('打包态与 preview：未设置 ELECTRON_RENDERER_URL', () => {
    // vi.stubEnv 传 undefined 即删除该变量，用例结束后由 unstubAllEnvs 恢复
    beforeEach(() => vi.stubEnv('ELECTRON_RENDERER_URL', undefined))

    it.each(['index.html', 'settings.html'])('接受窗口实际加载的 %s', (page) => {
      expect(isTrustedUpdatePage(loadedByWindows(page))).toBe(true)
    })

    it.each([
      ['同目录的其他页面', loadedByWindows('wizard.html')],
      ['带查询串', `${loadedByWindows('index.html')}?x=1`],
      ['目录之外的同名文件', pathToFileURL('/tmp/index.html').href],
      ['dev server 的地址', 'http://localhost:1234/index.html'],
      ['about:blank', 'about:blank'],
      ['空串', '']
    ])('拒绝：%s', (_name, url) => {
      expect(isTrustedUpdatePage(url)).toBe(false)
    })
  })
})
