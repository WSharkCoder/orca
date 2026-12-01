import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { Worker } from 'node:worker_threads'

const require = createRequire(import.meta.url)

function resolvePackageDir(packageName) {
  try {
    return dirname(require.resolve(`${packageName}/package.json`))
  } catch {
    return dirname(require.resolve(packageName))
  }
}

const runtimeWasm = join(resolvePackageDir('web-tree-sitter'), 'web-tree-sitter.wasm')
const grammars = [
  ['java', require.resolve('@lumis-sh/wasm-java/tree-sitter-java.wasm'), 'class OrderService {}'],
  [
    'kotlin',
    require.resolve('@lumis-sh/wasm-kotlin/tree-sitter-kotlin.wasm'),
    'class OrderService {}'
  ],
  [
    'groovy',
    require.resolve('@lumis-sh/wasm-groovy/tree-sitter-groovy.wasm'),
    'class OrderService {}'
  ]
]

async function verifyInWorker(language, languageWasm, source) {
  const worker = new Worker(new URL('./verify-tree-sitter-worker-entry.mjs', import.meta.url), {
    workerData: { runtimeWasm, languageWasm, language, source }
  })
  const result = await new Promise((resolve, reject) => {
    worker.once('message', resolve)
    worker.once('error', reject)
    worker.once('exit', (code) => {
      if (code !== 0) {
        reject(new Error(`${language} worker exited with ${code}`))
      }
    })
  })
  await worker.terminate()
  console.log(`${language}: worker root=${result.rootType} hasError=${result.hasError}`)
  if (result.hasError) {
    throw new Error(`${language} worker parse reported errors`)
  }
}

for (const [language, languageWasm, source] of grammars) {
  await verifyInWorker(language, languageWasm, source)
}

console.log('tree-sitter worker verification passed')
