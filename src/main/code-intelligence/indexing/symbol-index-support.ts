import type { FileStub, StubDeclaration } from '../../../shared/code-intelligence/stubs/file-stub'
import type { CodeSymbol } from '../../../shared/code-intelligence/symbols/code-symbol'

export type IndexedDeclaration = {
  declaration: StubDeclaration
  fileStub: FileStub
}

export function normalizeTypeText(typeText: string): string {
  let text = typeText
    .replace(/@[A-Za-z_][\w.]*(\([^)]*\))?/g, '')
    .replace(/\? extends\s+/g, '')
    .replace(/\? super\s+/g, '')
    .replace(/<[^<>]*(?:<[^<>]*>[^<>]*)*>/g, '')
    .replace(/\b(varargs\b)/g, '')
    .replace(/\.\.\./g, '')
    .replace(/\[\]/g, '')
    .replace(/\?+$/g, '')
    .replace(/!+$/g, '')
    .replace(/^final\s+/g, '')
  text = text.trim()
  if (text.startsWith('? ')) {
    text = text.slice(2).trim()
  }
  return text
}

export function simpleTypeName(typeText: string): string {
  const normalized = normalizeTypeText(typeText)
  const lastDot = normalized.lastIndexOf('.')
  return lastDot !== -1 ? normalized.slice(lastDot + 1) : normalized
}

export function flattenDeclaration(
  declaration: StubDeclaration,
  fileStub: FileStub,
  output: IndexedDeclaration[]
): void {
  output.push({ declaration, fileStub })
  for (const child of declaration.children) {
    flattenDeclaration(child, fileStub, output)
  }
}

export function declarationToSymbol(declaration: StubDeclaration, filePath: string): CodeSymbol {
  return {
    id: declaration.id,
    name: declaration.name,
    kind: declaration.kind,
    fqn: declaration.fqn,
    filePath,
    range: declaration.range,
    nameRange: declaration.nameRange,
    detail: declaration.typeText,
    children: declaration.children.map((child) => declarationToSymbol(child, filePath))
  }
}

export function pushMap(
  map: Map<string, IndexedDeclaration[]>,
  key: string,
  item: IndexedDeclaration
): void {
  const existing = map.get(key)
  if (existing) {
    existing.push(item)
  } else {
    map.set(key, [item])
  }
}

export function removeMap(
  map: Map<string, IndexedDeclaration[]>,
  key: string,
  item: IndexedDeclaration
): void {
  const existing = map.get(key)
  if (!existing) {
    return
  }
  const next = existing.filter((entry) => entry !== item)
  if (next.length === 0) {
    map.delete(key)
  } else {
    map.set(key, next)
  }
}
