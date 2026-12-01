import type { Node as TreeSitterNode, Point, Tree } from 'web-tree-sitter'
import type {
  CodeLocation,
  CodeRange
} from '../../../shared/code-intelligence/symbols/code-location'
import type { ResolveResult } from '../../../shared/code-intelligence/symbols/code-reference'
import type {
  FileStub,
  StubDeclaration,
  StubLanguage
} from '../../../shared/code-intelligence/stubs/file-stub'
import type { CodePosition } from '../../../shared/code-intelligence/protocol/code-intelligence-protocol'
import type { IndexedDeclaration, WorkspaceSymbolIndex } from '../indexing/workspace-symbol-index'
import { createTreeSitterText, type TreeSitterText } from '../parsers/tree-sitter-text'
import { localBindings } from './local-bindings'

const IDENTIFIER_TYPES = new Set([
  'identifier',
  'type_identifier',
  'field_identifier',
  'simple_identifier',
  'scoped_identifier',
  'scoped_type_identifier',
  'dotted_identifier'
])

export type LocalBinding = {
  name: string
  typeText: string
  range: CodeRange
}

export type ResolutionContext = {
  text: TreeSitterText
  tree: Tree
  stub: FileStub
  index: WorkspaceSymbolIndex
  enclosingType: StubDeclaration | null
  enclosingMethod: StubDeclaration | null
  locals: LocalBinding[]
}

export function isTypeDeclaration(declaration: StubDeclaration): boolean {
  return (
    declaration.kind === 'class' ||
    declaration.kind === 'interface' ||
    declaration.kind === 'enum' ||
    declaration.kind === 'record' ||
    declaration.kind === 'annotation' ||
    declaration.kind === 'object' ||
    declaration.kind === 'trait'
  )
}

export function containsPosition(range: CodeRange, position: CodePosition): boolean {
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

export function findEnclosingDeclaration(
  stub: FileStub,
  position: CodePosition,
  predicate: (declaration: StubDeclaration) => boolean
): StubDeclaration | null {
  let best: StubDeclaration | null = null
  const visit = (declaration: StubDeclaration): void => {
    if (predicate(declaration) && containsPosition(declaration.range, position)) {
      if (!best || declaration.range.startLine >= best.range.startLine) {
        best = declaration
      }
      for (const child of declaration.children) {
        visit(child)
      }
    }
  }
  for (const declaration of stub.declarations) {
    visit(declaration)
  }
  return best
}

export function pointFromPosition(text: TreeSitterText, position: CodePosition): Point {
  const lineIndex = Math.max(0, Math.min(position.line - 1, text.lines.length - 1))
  const line = text.lines[lineIndex] ?? ''
  const prefix = line.slice(0, Math.max(0, position.column - 1))
  return { row: lineIndex, column: Buffer.byteLength(prefix, 'utf8') }
}

export function nodeText(node: TreeSitterNode | null | undefined): string {
  return node?.text.trim() ?? ''
}

export function isInside(node: TreeSitterNode, types: ReadonlySet<string>): TreeSitterNode | null {
  let current: TreeSitterNode | null = node
  while (current) {
    if (types.has(current.type)) {
      return current
    }
    current = current.parent
  }
  return null
}

export function declarationLocation(item: IndexedDeclaration): CodeLocation {
  return {
    filePath: item.fileStub.filePath,
    range: item.declaration.nameRange,
    symbolId: item.declaration.id,
    kind: item.declaration.kind
  }
}

export function localLocation(range: CodeRange, filePath: string): CodeLocation {
  return { filePath, range }
}

export function result(targets: CodeLocation[], reason?: ResolveResult['reason']): ResolveResult {
  if (targets.length === 0) {
    return { status: 'not-found', targets: [], reason: reason ?? 'not-found' }
  }
  if (targets.length === 1) {
    return { status: 'resolved', targets }
  }
  return { status: 'candidates', targets, reason: reason ?? 'overload' }
}

export function localByName(context: ResolutionContext, name: string): LocalBinding | undefined {
  return context.locals.findLast((binding) => binding.name === name)
}

export function fieldTypeText(
  context: ResolutionContext,
  ownerFqn: string,
  name: string
): string | undefined {
  const fields = context.index.findFields(ownerFqn, name)
  return fields[0]?.declaration.typeText
}

export function typeFqnOf(entries: IndexedDeclaration[]): string | undefined {
  return entries.find((entry) => entry.declaration.fqn)?.declaration.fqn
}

export function resolveTypeText(
  context: ResolutionContext,
  typeText: string
): IndexedDeclaration[] {
  return context.index.resolveType(typeText, context.stub)
}

export function inferIdentifierType(context: ResolutionContext, name: string): string | undefined {
  const local = localByName(context, name)
  if (local) {
    return local.typeText
  }
  if (context.enclosingType?.fqn) {
    const fieldType = fieldTypeText(context, context.enclosingType.fqn, name)
    if (fieldType) {
      return fieldType
    }
  }
  const type = context.index.resolveType(name, context.stub)[0]
  return type?.declaration.fqn
}

export function findDeclarationById(
  context: ResolutionContext,
  symbolId: string
): StubDeclaration | undefined {
  const visit = (declaration: StubDeclaration): StubDeclaration | undefined => {
    if (declaration.id === symbolId) {
      return declaration
    }
    for (const child of declaration.children) {
      const found = visit(child)
      if (found) {
        return found
      }
    }
    return undefined
  }
  for (const stub of context.index.getAllFileStubs()) {
    for (const declaration of stub.declarations) {
      const found = visit(declaration)
      if (found) {
        return found
      }
    }
  }
  return undefined
}

export function buildResolutionContext(
  index: WorkspaceSymbolIndex,
  language: StubLanguage,
  filePath: string,
  source: string,
  tree: Tree,
  position: CodePosition
): { context: ResolutionContext; text: TreeSitterText } | null {
  const stub = index.getFileStub(filePath)
  if (!stub) {
    return null
  }
  const text = createTreeSitterText(source)
  const node = findIdentifierNode(tree, text, position)
  const enclosingType = findEnclosingDeclaration(stub, position, isTypeDeclaration)
  const enclosingMethod = findEnclosingDeclaration(
    stub,
    position,
    (declaration) =>
      declaration.kind === 'method' ||
      declaration.kind === 'function' ||
      declaration.kind === 'constructor'
  )
  const methodNode = node
    ? isInside(
        node,
        new Set([
          'method_declaration',
          'constructor_declaration',
          'function_declaration',
          'function_definition',
          'function_body'
        ])
      )
    : null
  const context: ResolutionContext = {
    text,
    tree,
    stub,
    index,
    enclosingType,
    enclosingMethod,
    locals: methodNode ? localBindings(language, text, methodNode) : []
  }
  return { context, text }
}

export function findIdentifierNode(
  tree: Tree,
  text: TreeSitterText,
  position: CodePosition
): TreeSitterNode | null {
  const point = pointFromPosition(text, position)
  let node = tree.rootNode.descendantForPosition(point)
  if (!node) {
    return null
  }
  while (node && !IDENTIFIER_TYPES.has(node.type) && node.parent) {
    if (
      node.type === 'method_invocation' ||
      node.type === 'field_access' ||
      node.type === 'object_creation_expression' ||
      node.type === 'call_expression' ||
      node.type === 'navigation_expression' ||
      node.type === 'function_call'
    ) {
      break
    }
    node = node.parent
  }
  return node ?? null
}
