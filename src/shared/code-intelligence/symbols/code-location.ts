import type { CodeSymbolKind } from './code-symbol'

/** 1-based line/column, UTF-16 columns; matches Monaco positions. */
export type CodeRange = {
  startLine: number
  startColumn: number
  endLine: number
  endColumn: number
}

export type CodeLocation = {
  filePath: string
  range: CodeRange
  symbolId?: string
  kind?: CodeSymbolKind
  worktreeId?: string
}
