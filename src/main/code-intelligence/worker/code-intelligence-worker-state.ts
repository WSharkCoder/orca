import { readFileSync } from 'node:fs'
import { readFile as readFileAsync } from 'node:fs/promises'
import { extname } from 'node:path'
import type { IndexStatus } from '../../../shared/code-intelligence/index-status'
import type { CodeIntelligenceWorkerResponse } from '../../../shared/code-intelligence/protocol/code-intelligence-protocol'
import type { FileStub, StubLanguage } from '../../../shared/code-intelligence/stubs/file-stub'
import { WorkspaceSymbolIndex } from '../indexing/workspace-symbol-index'
import { parseGroovyFileStub } from '../parsers/groovy-stub-parser'
import { parseJavaFileStub } from '../parsers/java-stub-parser'
import { parseKotlinFileStub } from '../parsers/kotlin-stub-parser'
import { TreeSitterRuntime } from '../parsers/tree-sitter-runtime'
import { buildSpringModel, type SpringModel } from '../spring/spring-model-analyzer'

const MAX_FILE_BYTES = 2 * 1024 * 1024
const PROGRESS_INTERVAL = 25

let runtime: TreeSitterRuntime | null = null
let index = new WorkspaceSymbolIndex()
let springModel: SpringModel | null = null
let currentRoot = ''
let status: IndexStatus = {
  phase: 'idle',
  indexedFiles: 0,
  totalFiles: 0,
  revision: 0
}

export function getRuntime(): TreeSitterRuntime {
  runtime ??= new TreeSitterRuntime()
  return runtime
}

export function languageForPath(filePath: string): StubLanguage | null {
  const extension = extname(filePath).toLowerCase()
  if (extension === '.java') {
    return 'java'
  }
  if (extension === '.kt') {
    return 'kotlin'
  }
  if (extension === '.groovy' || extension === '.gy' || extension === '.gvy') {
    return 'groovy'
  }
  return null
}

let sendStatusResponse: ((response: CodeIntelligenceWorkerResponse) => void) | null = null

export function setStatusSender(sender: (response: CodeIntelligenceWorkerResponse) => void): void {
  sendStatusResponse = sender
}

export function notifyIndexChanged(): void {
  publishStatus({ indexedFiles: index.fileCount, totalFiles: status.totalFiles })
}

export function removeIndexedFile(filePath: string): void {
  index.removeFile(filePath)
  rebuildSpringModel()
  notifyIndexChanged()
}

export function getStatus(): IndexStatus {
  return status
}

export function getIndex(): WorkspaceSymbolIndex {
  return index
}

export function ensureSpringModel(): SpringModel {
  springModel ??= buildSpringModel(index)
  return springModel
}

export function readSource(filePath: string): string | undefined {
  try {
    return readFileSync(filePath, 'utf8')
  } catch {
    return undefined
  }
}

function publishStatus(next: Partial<IndexStatus>): void {
  status = {
    ...status,
    ...next,
    revision: index.currentRevision
  }
  sendStatusResponse?.({ type: 'status', status })
}

function parseStub(
  filePath: string,
  source: string,
  language: StubLanguage,
  tree: Awaited<ReturnType<TreeSitterRuntime['parse']>>,
  size: number
): FileStub {
  const meta = { filePath, mtimeMs: 0, size }
  if (language === 'java') {
    return parseJavaFileStub(tree, source, meta)
  }
  if (language === 'kotlin') {
    return parseKotlinFileStub(tree, source, meta)
  }
  return parseGroovyFileStub(tree, source, meta)
}

async function parseFile(
  filePath: string,
  source: string,
  language: StubLanguage
): Promise<FileStub> {
  const tree = await getRuntime().parse(language, source)
  try {
    return parseStub(filePath, source, language, tree, Buffer.byteLength(source, 'utf8'))
  } finally {
    tree.delete()
  }
}

function rebuildSpringModel(): void {
  springModel = buildSpringModel(index)
}

export async function ensureFile(filePath: string, content?: string): Promise<FileStub | null> {
  const language = languageForPath(filePath)
  if (!language) {
    return null
  }
  if (content !== undefined) {
    const stub = await parseFile(filePath, content, language)
    index.upsertFile(stub)
    rebuildSpringModel()
    return stub
  }
  const existing = index.getFileStub(filePath)
  if (existing) {
    return existing
  }
  try {
    const source = await readFileAsync(filePath, 'utf8')
    if (Buffer.byteLength(source, 'utf8') > MAX_FILE_BYTES) {
      return null
    }
    const stub = await parseFile(filePath, source, language)
    index.upsertFile(stub)
    rebuildSpringModel()
    return stub
  } catch {
    return null
  }
}

export async function indexExternalFiles(files: string[]): Promise<number> {
  let count = 0
  for (const filePath of files) {
    if (index.getFileStub(filePath)) {
      count += 1
      continue
    }
    try {
      const source = await readFileAsync(filePath, 'utf8')
      if (Buffer.byteLength(source, 'utf8') > MAX_FILE_BYTES) {
        continue
      }
      const language = languageForPath(filePath)
      if (!language) {
        continue
      }
      const stub = await parseFile(filePath, source, language)
      stub.origin = 'dependency'
      index.upsertFile(stub)
      count += 1
    } catch {
      // A dependency source can disappear when Maven refreshes its local repository.
    }
  }
  if (count > 0) {
    notifyIndexChanged()
  }
  return count
}

export async function indexFiles(rootPath: string, files: string[]): Promise<void> {
  if (currentRoot !== rootPath) {
    currentRoot = rootPath
    index = new WorkspaceSymbolIndex()
    springModel = null
  }
  publishStatus({
    phase: 'indexing',
    indexedFiles: 0,
    totalFiles: files.length,
    message: undefined
  })
  let indexedFiles = 0
  let failedFiles = 0
  for (const filePath of files) {
    const language = languageForPath(filePath)
    if (!language) {
      continue
    }
    try {
      const buffer = await readFileAsync(filePath)
      if (buffer.byteLength > MAX_FILE_BYTES) {
        failedFiles += 1
        continue
      }
      const source = buffer.toString('utf8')
      const stub = await parseFile(filePath, source, language)
      index.upsertFile(stub)
      indexedFiles += 1
    } catch {
      failedFiles += 1
    }
    if (indexedFiles % PROGRESS_INTERVAL === 0) {
      publishStatus({ indexedFiles, totalFiles: files.length })
    }
  }
  rebuildSpringModel()
  publishStatus({
    phase: failedFiles > 0 ? 'partial' : 'ready',
    indexedFiles,
    totalFiles: files.length,
    message: failedFiles > 0 ? `${failedFiles} files were skipped` : undefined
  })
}
