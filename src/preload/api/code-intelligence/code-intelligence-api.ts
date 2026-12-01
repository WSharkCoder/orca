import type { IndexStatus } from '../../../shared/code-intelligence/index-status'
import type {
  CodeIntelligenceResult,
  CodePosition
} from '../../../shared/code-intelligence/protocol/code-intelligence-protocol'

export type CodeIntelligenceStatusEvent = {
  worktreeId: string
  rootPath: string
  status: IndexStatus
}

export type CodeIntelligenceWorkspaceArgs = {
  worktreeId: string
  rootPath: string
}

export type CodeIntelligenceFilePositionArgs = CodeIntelligenceWorkspaceArgs & {
  filePath: string
  position: CodePosition
  content?: string
}

export type CodeIntelligenceApi = {
  ensure: (args: CodeIntelligenceWorkspaceArgs) => Promise<IndexStatus>
  definition: (args: CodeIntelligenceFilePositionArgs) => Promise<CodeIntelligenceResult>
  references: (
    args: CodeIntelligenceFilePositionArgs & { includeDeclaration?: boolean }
  ) => Promise<CodeIntelligenceResult>
  documentSymbols: (
    args: CodeIntelligenceWorkspaceArgs & { filePath: string; content?: string }
  ) => Promise<CodeIntelligenceResult>
  workspaceSymbols: (
    args: CodeIntelligenceWorkspaceArgs & { query: string; limit?: number }
  ) => Promise<CodeIntelligenceResult>
  springBeans: (
    args: CodeIntelligenceWorkspaceArgs & { query?: string; limit?: number }
  ) => Promise<CodeIntelligenceResult>
  springInjectionPoints: (
    args: CodeIntelligenceWorkspaceArgs & { beanKey: string; limit?: number }
  ) => Promise<CodeIntelligenceResult>
  springBeanAt: (args: CodeIntelligenceFilePositionArgs) => Promise<CodeIntelligenceResult>
  getStatus: (args: { worktreeId: string }) => Promise<IndexStatus | null>
  cancel: (args: { worktreeId: string; requestId: number }) => Promise<void>
  indexExternal: (args: {
    worktreeId: string
    rootPath: string
    files: string[]
  }) => Promise<number>
  onStatus: (callback: (event: CodeIntelligenceStatusEvent) => void) => () => void
}
