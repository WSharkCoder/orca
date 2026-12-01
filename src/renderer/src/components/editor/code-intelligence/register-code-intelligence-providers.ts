import type * as Monaco from 'monaco-editor'
import type { CodeSymbol } from '../../../../../shared/code-intelligence/symbols/code-symbol'
import { isDirtyFile, workspaceContextForModel } from './workspace-context'

const CODE_INTELLIGENCE_LANGUAGES = ['java', 'kotlin', 'groovy'] as const

function symbolKind(monaco: typeof Monaco, kind: CodeSymbol['kind']): Monaco.languages.SymbolKind {
  switch (kind) {
    case 'class':
    case 'record':
      return monaco.languages.SymbolKind.Class
    case 'interface':
    case 'trait':
      return monaco.languages.SymbolKind.Interface
    case 'enum':
    case 'enumConstant':
      return monaco.languages.SymbolKind.Enum
    case 'object':
      return monaco.languages.SymbolKind.Object
    case 'method':
    case 'function':
    case 'constructor':
      return monaco.languages.SymbolKind.Method
    case 'field':
    case 'property':
      return monaco.languages.SymbolKind.Field
    case 'annotation':
      return monaco.languages.SymbolKind.Event
    case 'typealias':
      return monaco.languages.SymbolKind.Variable
  }
}

function toMonacoSymbol(
  monaco: typeof Monaco,
  symbol: CodeSymbol
): Monaco.languages.DocumentSymbol {
  return {
    name: symbol.name,
    detail: symbol.detail ?? '',
    kind: symbolKind(monaco, symbol.kind),
    tags: [],
    range: new monaco.Range(
      symbol.range.startLine,
      symbol.range.startColumn,
      symbol.range.endLine,
      symbol.range.endColumn
    ),
    selectionRange: new monaco.Range(
      symbol.nameRange.startLine,
      symbol.nameRange.startColumn,
      symbol.nameRange.endLine,
      symbol.nameRange.endColumn
    ),
    children: symbol.children?.map((child) => toMonacoSymbol(monaco, child)) ?? []
  }
}

export function registerCodeIntelligenceProviders(monaco: typeof Monaco): Monaco.IDisposable {
  const disposables = CODE_INTELLIGENCE_LANGUAGES.map((language) =>
    monaco.languages.registerDocumentSymbolProvider(language, {
      provideDocumentSymbols: async (model) => {
        const context = workspaceContextForModel(model.uri)
        if (!context) {
          return []
        }
        const result = await window.api.codeIntelligence.documentSymbols({
          worktreeId: context.worktreeId,
          rootPath: context.rootPath,
          filePath: context.filePath,
          content: isDirtyFile(context.filePath) ? model.getValue() : undefined
        })
        if (result.type !== 'documentSymbols') {
          return []
        }
        return result.result.symbols.map((symbol) => toMonacoSymbol(monaco, symbol))
      }
    })
  )
  return {
    dispose: () => {
      for (const disposable of disposables) {
        disposable.dispose()
      }
    }
  }
}
