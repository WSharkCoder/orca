import type {
  StubAnnotation,
  StubDeclaration
} from '../../../shared/code-intelligence/stubs/file-stub'
import type { IndexedDeclaration, WorkspaceSymbolIndex } from '../indexing/workspace-symbol-index'
import type { CodePosition } from '../../../shared/code-intelligence/protocol/code-intelligence-protocol'
import type { CodeRange } from '../../../shared/code-intelligence/symbols/code-location'

export function typeFqnOf(
  index: WorkspaceSymbolIndex,
  declaration: StubDeclaration,
  fileStub: IndexedDeclaration['fileStub'],
  typeText: string | undefined
): string | undefined {
  if (!typeText) {
    return declaration.fqn
  }
  const resolved = index.resolveType(typeText, fileStub)
  return resolved.find((item) => item.declaration.fqn)?.declaration.fqn
}

export function simpleAnnotationName(name: string): string {
  const dot = name.lastIndexOf('.')
  return dot !== -1 ? name.slice(dot + 1) : name
}

export function simpleTypeName(text: string): string {
  const withoutGenerics = text.replace(/<.*$/s, '').trim()
  const dot = withoutGenerics.lastIndexOf('.')
  return dot !== -1 ? withoutGenerics.slice(dot + 1) : withoutGenerics
}

export function annotationValues(annotation: StubAnnotation | undefined): string[] {
  if (!annotation?.argumentsText) {
    return []
  }
  return [...annotation.argumentsText.matchAll(/["']((?:\\.|[^"'\\])*)["']/g)].map((match) =>
    match[1]!.replace(/\\"/g, '"').replace(/\\'/g, "'")
  )
}

export function findAnnotation(
  annotations: readonly StubAnnotation[],
  name: string
): StubAnnotation | undefined {
  return annotations.find((annotation) => simpleAnnotationName(annotation.name) === name)
}

export function hasAnnotation(annotations: readonly StubAnnotation[], name: string): boolean {
  return findAnnotation(annotations, name) !== undefined
}

export function decapitalizeBeanName(className: string): string {
  if (className.length === 0) {
    return className
  }
  if (
    className.length > 1 &&
    className[0] === className[0]!.toUpperCase() &&
    className[1] === className[1]!.toUpperCase()
  ) {
    return className
  }
  return className[0]!.toLowerCase() + className.slice(1)
}

export function rangeContainsPosition(range: CodeRange, position: CodePosition): boolean {
  if (position.line < range.startLine || position.line > range.endLine) {
    return false
  }
  if (position.line === range.startLine && position.column < range.startColumn) {
    return false
  }
  if (position.line === range.endLine && position.column > range.endColumn) {
    return false
  }
  return true
}
