/* eslint-disable @typescript-eslint/explicit-function-return-type -- 原生构建工具 */
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'

export const sparklePin = JSON.parse(readFileSync('build/sparkle/sdk.json', 'utf8'))
const headersRoot = resolve('dist/sparkle-headers', sparklePin.electron)
function checksum(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex')
}
function obtain(file, url, expected) {
  if (existsSync(file) && checksum(file) === expected) return
  console.log(`[sparkle] 准备并校验构建输入：${url.split('/').at(-1)}`)
  mkdirSync(headersRoot, { recursive: true })
  const pending = `${file}.download`
  execFileSync(
    'curl',
    [
      '-fLsS',
      '--connect-timeout',
      '20',
      '--max-time',
      '180',
      '--speed-limit',
      '1024',
      '--speed-time',
      '30',
      '--retry',
      '2',
      '-o',
      pending,
      url
    ],
    { stdio: 'inherit' }
  )
  if (checksum(pending) !== expected) {
    rmSync(pending)
    throw new Error('原生构建输入 SHA-256 不匹配')
  }
  renameSync(pending, file)
}
export function buildSparkle(arch, frameworkDirectory) {
  if (!['arm64', 'x64'].includes(arch)) throw new Error('不支持的 Sparkle 架构')
  if (!frameworkDirectory) throw new Error('缺少已暂存的 Sparkle.framework 目录')
  const installed = JSON.parse(readFileSync('node_modules/electron/package.json', 'utf8')).version
  if (installed !== sparklePin.electron)
    throw new Error('Electron 版本变化，需要更新并验证原生构建输入')
  const headers = join(headersRoot, 'headers.tar.gz')
  obtain(
    headers,
    `https://artifacts.electronjs.org/headers/dist/v${sparklePin.electron}/node-v${sparklePin.electron}-headers.tar.gz`,
    sparklePin.headersSha256
  )
  execFileSync('tar', ['-xzf', headers, '-C', headersRoot])
  const output = resolve('dist/sparkle-native', arch, 'bridge.node')
  mkdirSync(join(output, '..'), { recursive: true })
  execFileSync(
    'clang',
    [
      '-fobjc-arc',
      '-fblocks',
      `-mmacosx-version-min=${sparklePin.deploymentTarget}`,
      '-arch',
      arch === 'x64' ? 'x86_64' : arch,
      '-shared',
      '-undefined',
      'dynamic_lookup',
      '-I',
      join(headersRoot, 'node_headers/include/node'),
      '-F',
      frameworkDirectory,
      '-framework',
      'Cocoa',
      '-framework',
      'Sparkle',
      '-Wl,-rpath,@executable_path/../Frameworks',
      'native/sparkle/bridge.m',
      '-o',
      output
    ],
    { stdio: 'inherit' }
  )
  return output
}
