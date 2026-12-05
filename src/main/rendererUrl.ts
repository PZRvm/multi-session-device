/** dev 下渲染页面的地址。与 updates 域的页面守卫（isTrustedUpdatePage）用同一个式子：
 *  守卫按 `new URL(page, ELECTRON_RENDERER_URL)` 计算可信地址；窗口加载若用字符串拼接，
 *  环境变量带尾斜杠或带路径时两边会分叉（评审记录 2026-12-05-branch-review）。
 *  只在 dev 分支调用，调用方先判断 `is.dev && process.env.ELECTRON_RENDERER_URL`；
 *  打包态与 preview 走 loadFile，不经过这里 */
export function rendererDevUrl(page: string): string {
  const base = process.env['ELECTRON_RENDERER_URL']
  if (!base) throw new Error('ELECTRON_RENDERER_URL 未设置：rendererDevUrl 只在 dev 分支调用')
  return new URL(page, base).href
}
