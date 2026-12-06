import type { CodeSymbol } from '../../../../../shared/code-intelligence/symbols/code-symbol'

const TYPE_KINDS = new Set<CodeSymbol['kind']>([
  'class',
  'interface',
  'enum',
  'record',
  'object',
  'annotation',
  'trait'
])
const METHOD_KINDS = new Set<CodeSymbol['kind']>(['method', 'constructor', 'function'])

function findMethod(
  symbols: readonly CodeSymbol[],
  line: number,
  enclosingClass: string | null
): { className: string; methodName: string; line: number } | null {
  for (const symbol of symbols) {
    if (line < symbol.range.startLine || line > symbol.range.endLine) {
      continue
    }
    if (TYPE_KINDS.has(symbol.kind)) {
      const current =
        symbol.fqn ?? (enclosingClass ? `${enclosingClass}.${symbol.name}` : symbol.name)
      const nested = findMethod(symbol.children ?? [], line, current)
      if (nested) {
        return nested
      }
      continue
    }
    if (METHOD_KINDS.has(symbol.kind)) {
      return {
        className: enclosingClass ?? '',
        methodName: symbol.name,
        // The declaration line, not an annotation or doc comment above it.
        line: symbol.nameRange.startLine
      }
    }
    const child = findMethod(symbol.children ?? [], line, enclosingClass)
    if (child) {
      return child
    }
  }
  return null
}

export async function methodBreakpointAtCursor(args: {
  worktreeId: string
  rootPath: string
  filePath: string
  line: number
}): Promise<{ className: string; methodName: string; line: number } | null> {
  const result = await window.api.codeIntelligence.documentSymbols({
    worktreeId: args.worktreeId,
    rootPath: args.rootPath,
    filePath: args.filePath
  })
  if (result.type !== 'documentSymbols') {
    return null
  }
  return findMethod(result.result.symbols, args.line, null)
}
