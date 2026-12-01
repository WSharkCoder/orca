import { unrefTimer } from '../../../shared/timers/unref-timer'
import { LazyWorkerThreadHost } from '../../worker-threads/lazy-worker-thread-host'
import { spawnWorkerThread } from '../../worker-threads/worker-thread-spawn'
import {
  currentWorkerEntryLayout,
  resolveWorkerThreadEntryPath
} from '../../worker-threads/worker-thread-entry-path'
import type { WorkerThreadFactory } from '../../worker-threads/worker-thread-transport'
import type { IndexStatus } from '../../../shared/code-intelligence/index-status'
import type {
  CodeIntelligenceQueryPayload,
  CodeIntelligenceResult,
  CodeIntelligenceWorkerRequest,
  CodeIntelligenceWorkerResponse
} from '../../../shared/code-intelligence/protocol/code-intelligence-protocol'

const IDLE_TEARDOWN_MS = 5 * 60 * 1000
const MAX_PENDING_REQUESTS = 128

function codeIntelligenceWorkerFactory(): WorkerThreadFactory {
  return () => {
    const path = resolveWorkerThreadEntryPath(
      currentWorkerEntryLayout(__dirname),
      'code-intelligence-worker-entry.js'
    )
    return spawnWorkerThread(path, {
      name: 'orca-code-intelligence',
      resourceLimits: { maxOldGenerationSizeMb: 512 }
    })
  }
}

type PendingRequest = {
  resolve: (result: CodeIntelligenceResult) => void
  reject: (error: Error) => void
}

type PendingExternalIndex = {
  resolve: (count: number) => void
  reject: (error: Error) => void
}

export class CodeIntelligenceWorkerClient {
  private nextRequestId = 0
  private readonly pending = new Map<number, PendingRequest>()
  private readonly externalPending = new Map<number, PendingExternalIndex>()
  private readonly host: LazyWorkerThreadHost<CodeIntelligenceWorkerResponse>
  private indexPromise: Promise<void> | null = null
  private indexResolve: (() => void) | null = null
  private indexReject: ((error: Error) => void) | null = null
  private idleTimer: ReturnType<typeof setTimeout> | null = null
  private disposed = false

  constructor(
    private readonly onStatus: (status: IndexStatus) => void,
    factory: WorkerThreadFactory = codeIntelligenceWorkerFactory()
  ) {
    this.host = new LazyWorkerThreadHost({
      factory,
      idleTeardownMs: 0,
      awaitRetirement: true,
      isIdle: () =>
        this.pending.size === 0 && this.externalPending.size === 0 && this.indexPromise === null,
      onMessage: (response) => this.handleResponse(response),
      onError: (error) => this.failAll(error),
      onExit: () => this.failAll(new Error('Code intelligence worker exited')),
      onUnavailable: () => {
        this.failAll(new Error('Code intelligence worker is unavailable'))
      }
    })
  }

  index(rootPath: string, files: string[]): Promise<void> {
    if (this.disposed) {
      return Promise.reject(new Error('Code intelligence worker is disposed'))
    }
    if (this.indexPromise) {
      return this.indexPromise
    }
    this.indexPromise = new Promise<void>((resolve, reject) => {
      this.indexResolve = resolve
      this.indexReject = reject
      this.send({ type: 'index', requestId: this.nextRequestId++, rootPath, files })
    }).finally(() => {
      this.indexPromise = null
      this.indexResolve = null
      this.indexReject = null
    })
    return this.indexPromise
  }

  request(request: CodeIntelligenceQueryPayload): Promise<CodeIntelligenceResult> {
    if (this.disposed) {
      return Promise.reject(new Error('Code intelligence worker is disposed'))
    }
    if (this.pending.size >= MAX_PENDING_REQUESTS) {
      return Promise.reject(new Error('Code intelligence worker queue is full'))
    }
    const requestId = this.nextRequestId++
    return new Promise<CodeIntelligenceResult>((resolve, reject) => {
      this.pending.set(requestId, { resolve, reject })
      this.clearIdleTimer()
      try {
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: requestId is the only field added to the typed query payload.
        this.send({ ...request, requestId } as CodeIntelligenceWorkerRequest)
      } catch (error) {
        this.pending.delete(requestId)
        reject(error instanceof Error ? error : new Error(String(error)))
      }
    })
  }

  indexExternal(files: string[]): Promise<number> {
    if (this.disposed) {
      return Promise.reject(new Error('Code intelligence worker is disposed'))
    }
    if (this.externalPending.size >= MAX_PENDING_REQUESTS) {
      return Promise.reject(new Error('Code intelligence worker queue is full'))
    }
    const requestId = this.nextRequestId++
    return new Promise<number>((resolve, reject) => {
      this.externalPending.set(requestId, { resolve, reject })
      this.clearIdleTimer()
      try {
        this.send({
          type: 'indexExternal',
          requestId,
          rootPath: '',
          files
        })
      } catch (error) {
        this.externalPending.delete(requestId)
        reject(error instanceof Error ? error : new Error(String(error)))
      }
    })
  }

  cancel(targetRequestId: number): void {
    if (this.disposed) {
      return
    }
    this.send({ type: 'cancel', requestId: this.nextRequestId++, targetRequestId })
  }

  dispose(): void {
    this.disposed = true
    this.clearIdleTimer()
    this.host.destroy()
    this.failAll(new Error('Code intelligence worker disposed'))
  }

  private send(request: CodeIntelligenceWorkerRequest): void {
    const worker = this.host.ensure()
    if (!worker) {
      throw new Error('Code intelligence worker is unavailable')
    }
    worker.postMessage(request)
  }

  private handleResponse(response: CodeIntelligenceWorkerResponse): void {
    if (response.type === 'status' || response.type === 'progress') {
      if (response.type === 'status') {
        this.onStatus(response.status)
      }
      return
    }
    if (response.type === 'ready') {
      this.onStatus(response.status)
      this.indexResolve?.()
      return
    }
    if (response.type === 'externalIndexed') {
      const pending = this.externalPending.get(response.requestId)
      if (pending) {
        this.externalPending.delete(response.requestId)
        pending.resolve(response.count)
        this.scheduleIdleTeardown()
      }
      return
    }
    if (response.type === 'result') {
      const pending = this.pending.get(response.requestId)
      if (pending) {
        this.pending.delete(response.requestId)
        pending.resolve(response.result)
        this.scheduleIdleTeardown()
      }
      return
    }
    if (response.type === 'error') {
      if (response.requestId !== undefined) {
        const pending = this.pending.get(response.requestId)
        if (pending) {
          this.pending.delete(response.requestId)
          pending.reject(new Error(response.message))
        }
        this.indexReject?.(new Error(response.message))
      } else {
        this.failAll(new Error(response.message))
      }
    }
  }

  private failAll(error: Error): void {
    for (const pending of this.pending.values()) {
      pending.reject(error)
    }
    this.pending.clear()
    for (const pending of this.externalPending.values()) {
      pending.reject(error)
    }
    this.externalPending.clear()
    this.indexReject?.(error)
    this.onStatus({
      phase: 'error',
      indexedFiles: 0,
      totalFiles: 0,
      revision: 0,
      message: error.message
    })
  }

  private scheduleIdleTeardown(): void {
    this.clearIdleTimer()
    if (this.pending.size > 0 || this.indexPromise) {
      return
    }
    const timer = setTimeout(() => {
      this.idleTimer = null
      if (this.pending.size === 0 && !this.indexPromise) {
        this.host.destroy()
      }
    }, IDLE_TEARDOWN_MS)
    unrefTimer(timer)
    this.idleTimer = timer
  }

  private clearIdleTimer(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer)
      this.idleTimer = null
    }
  }
}
