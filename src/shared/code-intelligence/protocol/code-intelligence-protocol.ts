import type { IndexStatus } from '../index-status'
import type {
  SpringBeansPage,
  SpringInjectionPointsPage,
  SpringInjectionTargets
} from '../spring/spring-model'
import type { ReferenceResult, ResolveResult } from '../symbols/code-reference'
import type { CodeDocumentSymbols, CodeSymbol } from '../symbols/code-symbol'

export type CodePosition = {
  /** 1-based line; Monaco convention. */
  line: number
  /** 1-based UTF-16 column; Monaco convention. */
  column: number
}

export type WorkspaceRef = {
  worktreeId: string
  rootPath: string
}

export type FilePositionRequest = WorkspaceRef & {
  filePath: string
  position: CodePosition
  content?: string
}

export type DefinitionRequest = FilePositionRequest
export type ReferencesRequest = FilePositionRequest & { includeDeclaration?: boolean }
export type DocumentSymbolsRequest = WorkspaceRef & { filePath: string; content?: string }
export type WorkspaceSymbolsRequest = WorkspaceRef & { query: string; limit?: number }
export type SpringBeansRequest = WorkspaceRef & { query?: string; limit?: number }
export type SpringInjectionPointsRequest = WorkspaceRef & { beanKey: string; limit?: number }
export type SpringBeanAtRequest = FilePositionRequest

export type CodeIntelligenceRequest =
  | ({ requestId: number; type: 'definition' } & DefinitionRequest)
  | ({ requestId: number; type: 'references' } & ReferencesRequest)
  | ({ requestId: number; type: 'documentSymbols' } & DocumentSymbolsRequest)
  | ({ requestId: number; type: 'workspaceSymbols' } & WorkspaceSymbolsRequest)
  | ({ requestId: number; type: 'springBeans' } & SpringBeansRequest)
  | ({ requestId: number; type: 'springInjectionPoints' } & SpringInjectionPointsRequest)
  | ({ requestId: number; type: 'springBeanAt' } & SpringBeanAtRequest)
  | { requestId: number; type: 'cancel'; targetRequestId: number }

export type CodeIntelligenceResult =
  | { type: 'definition'; result: ResolveResult }
  | { type: 'references'; result: ReferenceResult }
  | { type: 'documentSymbols'; result: CodeDocumentSymbols }
  | { type: 'workspaceSymbols'; result: CodeSymbol[] }
  | { type: 'springBeans'; result: SpringBeansPage }
  | { type: 'springInjectionPoints'; result: SpringInjectionPointsPage }
  | { type: 'springBeanAt'; result: SpringInjectionTargets }
  | { type: 'cancel'; result: null }

export type CodeIntelligenceResponse = {
  requestId: number
  result: CodeIntelligenceResult
}

export type CodeIntelligenceWorkerRequest =
  | ({ type: 'index'; rootPath: string; files: string[] } & { requestId: number })
  | ({ type: 'reindexFile'; rootPath: string; filePath: string; content?: string } & {
      requestId: number
    })
  | ({ type: 'removeFile'; rootPath: string; filePath: string } & { requestId: number })
  | ({ type: 'indexExternal'; rootPath: string; files: string[] } & { requestId: number })
  | ({
      type: 'definition'
      rootPath: string
      filePath: string
      position: CodePosition
      content?: string
    } & {
      requestId: number
    })
  | ({
      type: 'references'
      rootPath: string
      filePath: string
      position: CodePosition
      content?: string
      includeDeclaration?: boolean
    } & {
      requestId: number
    })
  | ({ type: 'documentSymbols'; rootPath: string; filePath: string; content?: string } & {
      requestId: number
    })
  | ({ type: 'workspaceSymbols'; rootPath: string; query: string; limit?: number } & {
      requestId: number
    })
  | ({ type: 'springBeans'; rootPath: string; query?: string; limit?: number } & {
      requestId: number
    })
  | ({ type: 'springInjectionPoints'; rootPath: string; beanKey: string; limit?: number } & {
      requestId: number
    })
  | ({
      type: 'springBeanAt'
      rootPath: string
      filePath: string
      position: CodePosition
      content?: string
    } & {
      requestId: number
    })
  | { type: 'cancel'; requestId: number; targetRequestId: number }
  | { type: 'dispose'; requestId: number }

type WithoutRequestId<T> = T extends unknown ? Omit<T, 'requestId'> : never

export type CodeIntelligenceExternalSourcesPayload = {
  worktreeId: string
  rootPath: string
  files: string[]
}

export type CodeIntelligenceQueryPayload = WithoutRequestId<
  Extract<
    CodeIntelligenceWorkerRequest,
    {
      type:
        | 'definition'
        | 'references'
        | 'documentSymbols'
        | 'workspaceSymbols'
        | 'springBeans'
        | 'springInjectionPoints'
        | 'springBeanAt'
        | 'reindexFile'
        | 'removeFile'
    }
  >
>

export type CodeIntelligenceWorkerResponse =
  | { type: 'status'; status: IndexStatus }
  | { type: 'progress'; indexedFiles: number; totalFiles: number }
  | { type: 'ready'; status: IndexStatus }
  | { type: 'indexed'; filePath: string; declarations: number }
  | { type: 'externalIndexed'; requestId: number; count: number }
  | {
      type: 'result'
      requestId: number
      result: CodeIntelligenceResult
    }
  | { type: 'error'; requestId?: number; message: string }
