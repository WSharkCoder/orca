import { isAbsolute, join, relative, resolve } from 'node:path'
import { unrefTimer } from '../../../shared/timers/unref-timer'
import { subscribeViaWatcherProcess } from '../../ipc/filesystem/watcher-process/parcel-watcher-process'
import type { WatcherProcessSubscription } from '../../ipc/filesystem/watcher-process/parcel-watcher-process-subscription'
import type { IndexStatus } from '../../../shared/code-intelligence/index-status'
import type {
  CodeIntelligenceQueryPayload,
  CodeIntelligenceResult
} from '../../../shared/code-intelligence/protocol/code-intelligence-protocol'
import { listQuickOpenFiles } from '../../ipc/filesystem/search/filesystem-list-files'
import { getDependencySourceRoot } from '../../java-tooling/maven/dependency-sources'
import type { Store } from '../../persistence/loading-store/store'
import { CodeIntelligenceWorkerClient } from '../worker/code-intelligence-worker-client'

const MAX_INDEX_FILES = 50_000

const INDEXED_EXTENSIONS = new Set(['.java', '.kt', '.groovy', '.gy', '.gvy'])

function isIndexedPath(relativePath: string): boolean {
  const lower = relativePath.toLowerCase()
  const dot = lower.lastIndexOf('.')
  return dot !== -1 && INDEXED_EXTENSIONS.has(lower.slice(dot))
}

export type CodeIntelligenceStatusEvent = {
  worktreeId: string
  rootPath: string
  status: IndexStatus
}

type WorkspaceEntry = {
  worktreeId: string
  rootPath: string
  client: CodeIntelligenceWorkerClient
  indexed: Promise<void>
  status: IndexStatus
  watcher?: WatcherProcessSubscription
  pendingTimers: Map<string, ReturnType<typeof setTimeout>>
}

export class WorkspaceIndexManager {
  private readonly workspaces = new Map<string, WorkspaceEntry>()

  constructor(
    private readonly store: Store,
    private readonly onStatus: (event: CodeIntelligenceStatusEvent) => void
  ) {}

  async ensureIndex(worktreeId: string, rootPath: string): Promise<IndexStatus> {
    const authorizedRoot = resolve(rootPath)
    let entry = this.workspaces.get(worktreeId)
    if (entry && entry.rootPath !== authorizedRoot) {
      entry.client.dispose()
      this.workspaces.delete(worktreeId)
      entry = undefined
    }
    if (!entry) {
      const client = new CodeIntelligenceWorkerClient((status) => {
        const current = this.workspaces.get(worktreeId)
        if (!current) {
          return
        }
        current.status = status
        this.onStatus({ worktreeId, rootPath: authorizedRoot, status })
      })
      const created: WorkspaceEntry = {
        worktreeId,
        rootPath: authorizedRoot,
        client,
        status: {
          phase: 'scanning',
          indexedFiles: 0,
          totalFiles: 0,
          revision: 0
        },
        indexed: Promise.resolve(),
        pendingTimers: new Map()
      }
      this.workspaces.set(worktreeId, created)
      created.indexed = this.startIndex(created)
      entry = created
    }
    return entry.status
  }

  async indexExternalSources(
    worktreeId: string,
    rootPath: string,
    files: readonly string[]
  ): Promise<number> {
    await this.ensureIndex(worktreeId, rootPath)
    const entry = this.workspaces.get(worktreeId)
    if (!entry) {
      return 0
    }
    await entry.indexed
    return entry.client.indexExternal([...files])
  }

  private async startIndex(entry: WorkspaceEntry): Promise<void> {
    try {
      const listed = await listQuickOpenFiles(
        entry.rootPath,
        this.store,
        undefined,
        undefined,
        MAX_INDEX_FILES,
        undefined,
        isIndexedPath
      )
      const files = listed.map((file) => (isAbsolute(file) ? file : join(entry.rootPath, file)))
      entry.status = {
        phase: 'indexing',
        indexedFiles: 0,
        totalFiles: files.length,
        revision: 0
      }
      this.onStatus({
        worktreeId: entry.worktreeId,
        rootPath: entry.rootPath,
        status: entry.status
      })
      await entry.client.index(entry.rootPath, files)
      void this.watchWorkspace(entry)
    } catch (error) {
      entry.status = {
        phase: 'error',
        indexedFiles: 0,
        totalFiles: 0,
        revision: 0,
        message: error instanceof Error ? error.message : String(error)
      }
      this.onStatus({
        worktreeId: entry.worktreeId,
        rootPath: entry.rootPath,
        status: entry.status
      })
    }
  }

  private async watchWorkspace(entry: WorkspaceEntry): Promise<void> {
    try {
      entry.watcher = await subscribeViaWatcherProcess(
        entry.rootPath,
        (error, events) => {
          if (error) {
            return
          }
          for (const event of events) {
            if (event.isDirectory || !isIndexedPath(event.path)) {
              continue
            }
            const pathInsideRoot = relative(entry.rootPath, event.path)
            if (!pathInsideRoot || pathInsideRoot.startsWith('..') || isAbsolute(pathInsideRoot)) {
              continue
            }
            const existing = entry.pendingTimers.get(event.path)
            if (existing) {
              clearTimeout(existing)
            }
            const timer = setTimeout(() => {
              entry.pendingTimers.delete(event.path)
              void entry.client
                .request(
                  event.type === 'delete'
                    ? {
                        type: 'removeFile',
                        rootPath: entry.rootPath,
                        filePath: event.path
                      }
                    : {
                        type: 'reindexFile',
                        rootPath: entry.rootPath,
                        filePath: event.path
                      }
                )
                .catch(() => undefined)
            }, 300)
            unrefTimer(timer)
            entry.pendingTimers.set(event.path, timer)
          }
        },
        {
          ignoreGlobs: [
            '**/node_modules/**',
            '**/target/**',
            '**/build/**',
            '**/.gradle/**',
            '**/out/**'
          ]
        },
        { onInterruption: () => undefined }
      )
    } catch {
      entry.watcher = undefined
    }
  }

  async request(
    worktreeId: string,
    rootPath: string,
    request: CodeIntelligenceQueryPayload
  ): Promise<CodeIntelligenceResult> {
    await this.ensureIndex(worktreeId, rootPath)
    const entry = this.workspaces.get(worktreeId)
    if (!entry) {
      throw new Error('Code intelligence workspace is unavailable')
    }
    if ('filePath' in request) {
      const relativePath = relative(entry.rootPath, request.filePath)
      const dependencyPath = relative(getDependencySourceRoot(), request.filePath)
      const insideWorkspace =
        relativePath.length > 0 && !relativePath.startsWith('..') && !isAbsolute(relativePath)
      const insideDependencies =
        dependencyPath.length > 0 && !dependencyPath.startsWith('..') && !isAbsolute(dependencyPath)
      if (!insideWorkspace && !insideDependencies) {
        throw new Error('Code intelligence file is outside the workspace')
      }
    }
    return entry.client.request(request)
  }

  status(worktreeId: string): IndexStatus | undefined {
    return this.workspaces.get(worktreeId)?.status
  }

  cancel(worktreeId: string, requestId: number): void {
    this.workspaces.get(worktreeId)?.client.cancel(requestId)
  }

  disposeAll(): void {
    for (const entry of this.workspaces.values()) {
      for (const timer of entry.pendingTimers.values()) {
        clearTimeout(timer)
      }
      void entry.watcher?.unsubscribe().catch(() => undefined)
      entry.client.dispose()
    }
    this.workspaces.clear()
  }
}
