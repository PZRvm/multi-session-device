import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// 与 electron.vite.config.ts / tsconfig paths 的 @shared 别名保持同一指向
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@shared': fileURLToPath(new URL('./src/shared', import.meta.url))
    }
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts'],
    // vmThreads 池：每工作线程建一次 jsdom（forks 池每文件各建一次，145 次/40-56s
    // 占全套 1/3）；审计实测全套 18-24s→6.5s。VM 缺失的 web 全局在 vitest.setup.ts 补
    pool: 'vmThreads',
    include: ['src/**/*.test.{ts,tsx}']
  }
})
