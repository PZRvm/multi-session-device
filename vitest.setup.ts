import * as web from 'node:stream/web'

// vmThreads 的 VM 上下文不继承 Node 的 web 全局（ReadableStream/WritableStream 等），
// 而 @yume-chan/stream-extra 在模块顶层就消费它们——forks 池没这问题，换 vmThreads
// 池（全套约 3 倍提速）必须补齐。按 node:stream/web 导出面批量注入缺失项
const globals = globalThis as unknown as Record<string, unknown>
for (const [name, value] of Object.entries(web)) {
  if (typeof globals[name] === 'undefined') {
    globals[name] = value
  }
}
