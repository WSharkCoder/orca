import type { FileStub } from '../../../shared/code-intelligence/stubs/file-stub'
import type { IndexedDeclaration } from './symbol-index-support'
import { normalizeTypeText, simpleTypeName } from './symbol-index-support'

export function resolveTypeInIndex(
  typesByFqn: Map<string, IndexedDeclaration[]>,
  typesBySimpleName: Map<string, IndexedDeclaration[]>,
  typeText: string,
  fromFile: FileStub
): IndexedDeclaration[] {
  const normalized = normalizeTypeText(typeText)
  if (!normalized || normalized === 'def' || normalized === 'var' || normalized === 'auto') {
    return []
  }
  const exact = typesByFqn.get(normalized)
  if (exact && exact.length > 0) {
    return exact
  }
  const simple = simpleTypeName(normalized)
  const sameFile = typesBySimpleName
    .get(simple)
    ?.filter((item) => item.fileStub.filePath === fromFile.filePath)
  if (sameFile && sameFile.length > 0) {
    return sameFile
  }
  const samePackage = typesBySimpleName
    .get(simple)
    ?.filter(
      (item) =>
        item.fileStub.packageName === fromFile.packageName &&
        (item.declaration.fqn ?? '').startsWith(`${fromFile.packageName}.`)
    )
  if (samePackage && samePackage.length > 0) {
    return samePackage
  }
  const imported = resolveImportedType(typesByFqn, simple, normalized, fromFile)
  if (imported.length > 0) {
    return imported
  }
  return typesBySimpleName.get(simple) ?? []
}

function resolveImportedType(
  typesByFqn: Map<string, IndexedDeclaration[]>,
  simpleName: string,
  normalized: string,
  fromFile: FileStub
): IndexedDeclaration[] {
  for (const item of fromFile.imports) {
    if (item.static) {
      continue
    }
    if (item.alias) {
      if (item.alias === simpleName) {
        const target = typesByFqn.get(item.text)
        if (target && target.length > 0) {
          return target
        }
      }
      continue
    }
    if (item.wildcard) {
      const target = typesByFqn.get(`${item.text.replace(/\.\*$/, '')}.${simpleName}`)
      if (target && target.length > 0) {
        return target
      }
      continue
    }
    if ((item.text.split('.').at(-1) ?? '') === simpleName) {
      const target = typesByFqn.get(item.text)
      if (target && target.length > 0) {
        return target
      }
    }
  }
  const fqnImport = fromFile.imports.find(
    (item) => !item.wildcard && !item.static && item.text.endsWith(`.${normalized}`)
  )
  if (fqnImport) {
    return typesByFqn.get(fqnImport.text) ?? []
  }
  return []
}
