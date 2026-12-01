import type { CodeRange } from './code-location'

export type CodeSymbolKind =
  | 'class'
  | 'interface'
  | 'enum'
  | 'record'
  | 'annotation'
  | 'object'
  | 'trait'
  | 'method'
  | 'constructor'
  | 'function'
  | 'property'
  | 'field'
  | 'enumConstant'
  | 'typealias'

export type CodeSymbol = {
  id: string
  name: string
  kind: CodeSymbolKind
  fqn?: string
  ownerId?: string
  filePath?: string
  range: CodeRange
  nameRange: CodeRange
  detail?: string
  children?: CodeSymbol[]
}

export type CodeDocumentSymbols = {
  filePath: string
  symbols: CodeSymbol[]
}
