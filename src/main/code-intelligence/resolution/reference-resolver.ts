import type { Node as TreeSitterNode, Tree } from 'web-tree-sitter'
import type {
  CodeLocation,
  CodeRange
} from '../../../shared/code-intelligence/symbols/code-location'
import type { ReferenceResult } from '../../../shared/code-intelligence/symbols/code-reference'
import type {
  FileStub,
  StubDeclaration,
  StubLanguage
} from '../../../shared/code-intelligence/stubs/file-stub'
import type { CodePosition } from '../../../shared/code-intelligence/protocol/code-intelligence-protocol'
import type { WorkspaceSymbolIndex } from '../indexing/workspace-symbol-index'
import type { TreeSitterRuntime } from '../parsers/tree-sitter-runtime'
import { resolveDefinition } from './definition-resolver'

const REFERENCE_LIMIT = 500
const CANDIDATE_FILE_LIMIT = 300

type ReferenceResolverDeps = {
  index: WorkspaceSymbolIndex
  runtime: TreeSitterRuntime
  readSource: (filePath: string) => string | undefined
}

function containsPosition(range: CodeRange, position: CodePosition): boolean {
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

function findDeclarationAtPosition(
  stub: FileStub,
  position: CodePosition
): StubDeclaration | undefined {
  let found: StubDeclaration | undefined
  const visit = (declaration: StubDeclaration): void => {
    if (containsPosition(declaration.nameRange, position)) {
      found = declaration
      return
    }
    for (const child of declaration.children) {
      visit(child)
    }
  }
  for (const declaration of stub.declarations) {
    visit(declaration)
  }
  return found
}

function findDeclarationById(
  index: WorkspaceSymbolIndex,
  symbolId: string
): { declaration: StubDeclaration; stub: FileStub } | undefined {
  const visit = (
    declaration: StubDeclaration,
    stub: FileStub
  ): { declaration: StubDeclaration; stub: FileStub } | undefined => {
    if (declaration.id === symbolId) {
      return { declaration, stub }
    }
    for (const child of declaration.children) {
      const found = visit(child, stub)
      if (found) {
        return found
      }
    }
    return undefined
  }
  for (const stub of index.getAllFileStubs()) {
    for (const declaration of stub.declarations) {
      const found = visit(declaration, stub)
      if (found) {
        return found
      }
    }
  }
  return undefined
}

function positionOfNodeStart(source: string, node: TreeSitterNode, name: string): CodePosition {
  const lines = source.split(/\r\n|\r|\n/)
  const line = lines[node.startPosition.row] ?? ''
  const prefix = Buffer.from(line, 'utf8').subarray(0, node.startPosition.column).toString('utf8')
  const localIndex = node.text.lastIndexOf(name)
  return {
    line: node.startPosition.row + 1,
    column: prefix.length + Math.max(0, localIndex) + 1
  }
}

function locationFromRange(filePath: string, range: CodeRange): CodeLocation {
  return { filePath, range }
}

function isTargetLocation(
  location: CodeLocation,
  target: StubDeclaration,
  targetFilePath: string
): boolean {
  return (
    location.symbolId === target.id ||
    (location.filePath === targetFilePath &&
      location.range.startLine === target.nameRange.startLine &&
      location.range.startColumn === target.nameRange.startColumn)
  )
}

export async function findReferences(
  deps: ReferenceResolverDeps,
  language: StubLanguage,
  filePath: string,
  source: string,
  tree: Tree,
  position: CodePosition,
  includeDeclaration: boolean
): Promise<ReferenceResult> {
  const stub = deps.index.getFileStub(filePath)
  if (!stub) {
    return { locations: [], truncated: false }
  }
  let target = findDeclarationAtPosition(stub, position)
  let targetFilePath = filePath
  if (!target) {
    const resolved = resolveDefinition(deps.index, language, filePath, source, tree, position)
    const symbolId = resolved.targets[0]?.symbolId
    if (symbolId) {
      const found = findDeclarationById(deps.index, symbolId)
      target = found?.declaration
      targetFilePath = found?.stub.filePath ?? resolved.targets[0]?.filePath ?? filePath
    }
  }
  if (!target) {
    return { locations: [], truncated: false }
  }
  const name = target.name
  const results: CodeLocation[] = []
  const seen = new Set<string>()
  if (includeDeclaration) {
    results.push(locationFromRange(targetFilePath, target.nameRange))
    seen.add(`${targetFilePath}:${target.nameRange.startLine}:${target.nameRange.startColumn}`)
  }
  const candidates: {
    filePath: string
    language: StubLanguage
    source: string
    tree: Tree
    isCurrent: boolean
  }[] = [{ filePath, language, source, tree, isCurrent: true }]
  for (const candidate of deps.index.getAllFileStubs()) {
    if (candidate.filePath === filePath) {
      continue
    }
    candidates.push({
      filePath: candidate.filePath,
      language: candidate.language,
      source: '',
      tree: tree,
      isCurrent: false
    })
  }
  let scannedFiles = 0
  for (const candidate of candidates) {
    if (scannedFiles >= CANDIDATE_FILE_LIMIT) {
      return { locations: results, truncated: true }
    }
    const candidateSource = candidate.isCurrent
      ? candidate.source
      : deps.readSource(candidate.filePath)
    if (!candidateSource || !candidateSource.includes(name)) {
      continue
    }
    scannedFiles += 1
    const candidateTree = candidate.isCurrent
      ? candidate.tree
      : await deps.runtime.parse(candidate.language, candidateSource)
    for (const node of candidateTree.rootNode.descendantsOfType([
      'identifier',
      'type_identifier',
      'field_identifier',
      'simple_identifier',
      'scoped_identifier',
      'scoped_type_identifier',
      'dotted_identifier'
    ])) {
      if (node.text !== name && !node.text.endsWith(`.${name}`)) {
        continue
      }
      const occurrencePosition = positionOfNodeStart(candidateSource, node, name)
      if (
        containsPosition(target.nameRange, occurrencePosition) &&
        targetFilePath === candidate.filePath
      ) {
        continue
      }
      const resolved = resolveDefinition(
        deps.index,
        candidate.language,
        candidate.filePath,
        candidateSource,
        candidateTree,
        occurrencePosition
      )
      if (!resolved.targets.some((item) => isTargetLocation(item, target, targetFilePath))) {
        continue
      }
      const range: CodeRange = {
        startLine: occurrencePosition.line,
        startColumn: occurrencePosition.column,
        endLine: occurrencePosition.line,
        endColumn: occurrencePosition.column + name.length
      }
      const key = `${candidate.filePath}:${range.startLine}:${range.startColumn}`
      if (!seen.has(key)) {
        seen.add(key)
        results.push(locationFromRange(candidate.filePath, range))
      }
      if (results.length >= REFERENCE_LIMIT) {
        if (!candidate.isCurrent) {
          candidateTree.delete()
        }
        return { locations: results, truncated: true }
      }
    }
    if (!candidate.isCurrent) {
      candidateTree.delete()
    }
  }
  return { locations: results, truncated: false }
}
