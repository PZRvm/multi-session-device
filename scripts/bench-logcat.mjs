/* eslint-disable @typescript-eslint/explicit-function-return-type -- Node runs this comparison directly as JavaScript. */
import { execFileSync } from 'node:child_process'
import { EventEmitter } from 'node:events'
import { readFileSync } from 'node:fs'
import { performance } from 'node:perf_hooks'
import ts from 'typescript'

const baseline = process.argv[2]
if (!baseline) throw new Error('Usage: node scripts/bench-logcat.mjs <baseline-ref>')

const sourcePath = 'src/main/logcat/index.ts'
const compile = (source) => {
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }
  })
  return new Function('require', 'exports', outputText)
}
const before = compile(
  execFileSync('git', ['show', '--end-of-options', `${baseline}:${sourcePath}`], {
    encoding: 'utf8'
  })
)
const after = compile(readFileSync(sourcePath, 'utf8'))

const linesPerChunk = 200
const chunks = Array.from({ length: 2500 }, (_, chunk) =>
  Array.from(
    { length: linesPerChunk },
    (_, line) => `logcat benchmark line ${chunk * linesPerChunk + line}\n`
  ).join('')
)

async function measure(loadManager) {
  const stdout = Object.assign(new EventEmitter(), { setEncoding: () => undefined })
  const child = Object.assign(new EventEmitter(), { stdout, exitCode: 0, signalCode: null })
  const imports = {
    '../emulator/adbRecovery': { adbRecovery: { assertOpen: () => undefined } },
    'node:child_process': { spawn: () => child },
    electron: {},
    '@shared/ipc-channels': {},
    '../locale': {}
  }
  const exports = {}
  loadManager((path) => {
    if (!Object.hasOwn(imports, path)) throw new Error(`Unexpected import: ${path}`)
    return imports[path]
  }, exports)
  const manager = exports.createLogcatManager({ adbPath: () => 'adb', toolEnv: () => ({}) })
  manager.ensureSession({ id: 'bench', runId: 'bench', serial: 'bench' })
  const start = performance.now()
  for (const chunk of chunks) stdout.emit('data', chunk)
  const elapsed = performance.now() - start
  await manager.destroyAll()
  return elapsed
}

const samples = new Map([
  [before, []],
  [after, []]
])
await measure(before)
await measure(after)
for (let i = 0; i < 7; i++) {
  for (const variant of i % 2 === 0 ? [before, after] : [after, before]) {
    samples.get(variant).push(await measure(variant))
  }
}
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]
const previous = median(samples.get(before))
const current = median(samples.get(after))
console.log(
  `${process.version}, ${chunks.length * linesPerChunk} lines, no subscribers, seven runs per version`
)
console.log(
  `Baseline ${baseline} (ms):`,
  samples
    .get(before)
    .map((value) => value.toFixed(2))
    .join(', ')
)
console.log(
  'Working tree (ms):',
  samples
    .get(after)
    .map((value) => value.toFixed(2))
    .join(', ')
)
console.log(
  `Medians ${previous.toFixed(2)} ms → ${current.toFixed(2)} ms (${(previous / current).toFixed(2)}x)`
)
