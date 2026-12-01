import { parentPort, workerData } from 'node:worker_threads'
import { Parser, Language } from 'web-tree-sitter'

await Parser.init({ locateFile: () => workerData.runtimeWasm })
const language = await Language.load(workerData.languageWasm)
const parser = new Parser()
parser.setLanguage(language)
const tree = parser.parse(workerData.source)
parentPort.postMessage({
  language: workerData.language,
  rootType: tree.rootNode.type,
  hasError: tree.rootNode.hasError
})
parser.delete()
