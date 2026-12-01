import { BrowserWindow, ipcMain } from 'electron'
import type { IndexStatus } from '../../../shared/code-intelligence/index-status'
import type {
  CodeIntelligenceQueryPayload,
  CodeIntelligenceResult
} from '../../../shared/code-intelligence/protocol/code-intelligence-protocol'
import path from 'node:path'
import { WorkspaceIndexManager } from '../../code-intelligence/indexing/workspace-index-manager'
import { getDependencySourceRoot } from '../../java-tooling/maven/dependency-sources'
import type { Store } from '../../persistence/loading-store/store'
import { registerLazyIpcHandleGroup } from '../lazy-ipc-handle-group'

const CODE_INTELLIGENCE_CHANNELS = [
  'codeIntelligence:ensure',
  'codeIntelligence:request',
  'codeIntelligence:status',
  'codeIntelligence:cancel',
  'codeIntelligence:indexExternal'
] as const

type RequestArgs = {
  worktreeId: string
  rootPath: string
  request: CodeIntelligenceQueryPayload
}

let manager: WorkspaceIndexManager | null = null

function getManager(store: Store): WorkspaceIndexManager {
  manager ??= new WorkspaceIndexManager(store, (event) => {
    for (const window of BrowserWindow.getAllWindows()) {
      window.webContents.send('codeIntelligence:status', event)
    }
  })
  return manager
}

function assertString(value: unknown, name: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`Invalid ${name}`)
  }
  return value
}

export function registerCodeIntelligenceHandlers(store: Store): void {
  registerLazyIpcHandleGroup(CODE_INTELLIGENCE_CHANNELS, async (ipc) => {
    ipc.handle(
      'codeIntelligence:ensure',
      async (_event, args: { worktreeId: string; rootPath: string }) => {
        const worktreeId = assertString(args?.worktreeId, 'worktreeId')
        const rootPath = assertString(args?.rootPath, 'rootPath')
        return getManager(store).ensureIndex(worktreeId, rootPath)
      }
    )
    ipc.handle(
      'codeIntelligence:request',
      async (_event, args: RequestArgs): Promise<CodeIntelligenceResult> => {
        const worktreeId = assertString(args?.worktreeId, 'worktreeId')
        const rootPath = assertString(args?.rootPath, 'rootPath')
        if (!args?.request || typeof args.request.type !== 'string') {
          throw new Error('Invalid code intelligence request')
        }
        return getManager(store).request(worktreeId, rootPath, args.request)
      }
    )
    ipc.handle('codeIntelligence:status', async (_event, args: { worktreeId: string }) => {
      const worktreeId = assertString(args?.worktreeId, 'worktreeId')
      return getManager(store).status(worktreeId) ?? null
    })
    ipc.handle(
      'codeIntelligence:indexExternal',
      async (
        _event,
        args: { worktreeId: string; rootPath: string; files: string[] }
      ): Promise<number> => {
        const worktreeId = assertString(args?.worktreeId, 'worktreeId')
        const rootPath = assertString(args?.rootPath, 'rootPath')
        if (!Array.isArray(args.files)) {
          throw new Error('Invalid dependency source files')
        }
        const sourceRoot = path.resolve(getDependencySourceRoot())
        const files = args.files.filter((file) => {
          if (typeof file !== 'string') {
            return false
          }
          const relative = path.relative(sourceRoot, path.resolve(file))
          return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative)
        })
        return getManager(store).indexExternalSources(worktreeId, rootPath, files)
      }
    )
    ipc.handle(
      'codeIntelligence:cancel',
      async (_event, args: { worktreeId: string; requestId: number }) => {
        const worktreeId = assertString(args?.worktreeId, 'worktreeId')
        if (typeof args?.requestId !== 'number') {
          throw new Error('Invalid requestId')
        }
        getManager(store).cancel(worktreeId, args.requestId)
      }
    )
  })
}

export function disposeCodeIntelligence(): void {
  manager?.disposeAll()
  manager = null
  for (const channel of CODE_INTELLIGENCE_CHANNELS) {
    ipcMain.removeHandler(channel)
  }
}

export type { IndexStatus }
