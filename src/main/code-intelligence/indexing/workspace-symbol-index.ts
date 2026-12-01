import type { FileStub, StubImport } from '../../../shared/code-intelligence/stubs/file-stub'
import type { CodeSymbol } from '../../../shared/code-intelligence/symbols/code-symbol'
import {
  declarationToSymbol,
  flattenDeclaration,
  pushMap,
  removeMap,
  type IndexedDeclaration
} from './symbol-index-support'
import { resolveTypeInIndex } from './type-resolution'

export type { IndexedDeclaration } from './symbol-index-support'

export class WorkspaceSymbolIndex {
  private readonly fileStubs = new Map<string, FileStub>()
  private readonly allDeclarations: IndexedDeclaration[] = []
  private readonly typesByFqn = new Map<string, IndexedDeclaration[]>()
  private readonly typesBySimpleName = new Map<string, IndexedDeclaration[]>()
  private readonly methodsByName = new Map<string, IndexedDeclaration[]>()
  private readonly fieldsByName = new Map<string, IndexedDeclaration[]>()
  private readonly declarationsByFile = new Map<string, IndexedDeclaration[]>()
  private revision = 0

  get fileCount(): number {
    return this.fileStubs.size
  }

  get currentRevision(): number {
    return this.revision
  }

  upsertFile(fileStub: FileStub): void {
    this.removeFile(fileStub.filePath)
    this.fileStubs.set(fileStub.filePath, fileStub)
    const fileDeclarations: IndexedDeclaration[] = []
    for (const declaration of fileStub.declarations) {
      flattenDeclaration(declaration, fileStub, fileDeclarations)
    }
    this.declarationsByFile.set(fileStub.filePath, fileDeclarations)
    for (const item of fileDeclarations) {
      this.allDeclarations.push(item)
      this.indexDeclaration(item)
    }
    this.revision += 1
  }

  removeFile(filePath: string): void {
    if (!this.fileStubs.delete(filePath)) {
      return
    }
    const removed = this.declarationsByFile.get(filePath) ?? []
    this.declarationsByFile.delete(filePath)
    for (const item of removed) {
      this.unindexDeclaration(item)
      const index = this.allDeclarations.indexOf(item)
      if (index !== -1) {
        this.allDeclarations.splice(index, 1)
      }
    }
    this.revision += 1
  }

  getFileStub(filePath: string): FileStub | undefined {
    return this.fileStubs.get(filePath)
  }

  getAllFileStubs(): FileStub[] {
    return [...this.fileStubs.values()]
  }

  getFileDeclarations(filePath: string): IndexedDeclaration[] {
    return this.declarationsByFile.get(filePath) ?? []
  }

  documentSymbols(filePath: string): CodeSymbol[] {
    const stub = this.fileStubs.get(filePath)
    return stub
      ? stub.declarations.map((declaration) => declarationToSymbol(declaration, filePath))
      : []
  }

  searchSymbols(query: string, limit = 200): CodeSymbol[] {
    const normalized = query.trim().toLowerCase()
    const results: CodeSymbol[] = []
    for (const item of this.allDeclarations) {
      const name = item.declaration.name
      if (normalized.length > 0) {
        const lowered = name.toLowerCase()
        if (
          !lowered.includes(normalized) &&
          !(item.declaration.fqn ?? '').toLowerCase().includes(normalized)
        ) {
          continue
        }
      }
      results.push(declarationToSymbol(item.declaration, item.fileStub.filePath))
      if (results.length >= limit) {
        break
      }
    }
    return results
  }

  resolveType(typeText: string, fromFile: FileStub): IndexedDeclaration[] {
    return resolveTypeInIndex(this.typesByFqn, this.typesBySimpleName, typeText, fromFile)
  }

  findMethods(typeFqn: string | undefined, name: string): IndexedDeclaration[] {
    const direct = this.methodsByName.get(name) ?? []
    if (!typeFqn) {
      return direct
    }
    const typeFqns = this.typeHierarchyFqns(typeFqn)
    return direct.filter(
      (item) => item.declaration.ownerFqn !== undefined && typeFqns.has(item.declaration.ownerFqn)
    )
  }

  findFields(typeFqn: string | undefined, name: string): IndexedDeclaration[] {
    const direct = this.fieldsByName.get(name) ?? []
    if (!typeFqn) {
      return direct
    }
    const typeFqns = this.typeHierarchyFqns(typeFqn)
    return direct.filter(
      (item) => item.declaration.ownerFqn !== undefined && typeFqns.has(item.declaration.ownerFqn)
    )
  }

  fieldsOf(typeFqn: string): IndexedDeclaration[] {
    return this.allDeclarations.filter(
      (item) => item.declaration.ownerFqn === typeFqn && item.declaration.kind === 'field'
    )
  }

  methodsOf(typeFqn: string): IndexedDeclaration[] {
    return this.allDeclarations.filter(
      (item) =>
        item.declaration.ownerFqn === typeFqn &&
        (item.declaration.kind === 'method' ||
          item.declaration.kind === 'function' ||
          item.declaration.kind === 'constructor')
    )
  }

  typeHierarchyFqns(typeFqn: string): Set<string> {
    const result = new Set<string>()
    const queue = [typeFqn]
    while (queue.length > 0) {
      const current = queue.shift()!
      if (result.has(current)) {
        continue
      }
      result.add(current)
      const entries = this.typesByFqn.get(current) ?? []
      for (const entry of entries) {
        for (const supertype of entry.declaration.supertypes ?? []) {
          const resolved = this.resolveType(supertype, entry.fileStub)
          for (const item of resolved) {
            if (item.declaration.fqn && !result.has(item.declaration.fqn)) {
              queue.push(item.declaration.fqn)
            }
          }
        }
      }
    }
    return result
  }

  subtypesOf(typeFqn: string): IndexedDeclaration[] {
    const result: IndexedDeclaration[] = []
    for (const item of this.allDeclarations) {
      const fqn = item.declaration.fqn
      if (!fqn || fqn === typeFqn) {
        continue
      }
      if (this.typeHierarchyFqns(fqn).has(typeFqn)) {
        result.push(item)
      }
    }
    return result
  }

  findByNames(names: readonly string[]): IndexedDeclaration[] {
    const result: IndexedDeclaration[] = []
    for (const name of names) {
      result.push(...(this.methodsByName.get(name) ?? []))
      result.push(...(this.fieldsByName.get(name) ?? []))
      result.push(...(this.typesBySimpleName.get(name) ?? []))
    }
    return [...new Set(result)]
  }

  typeDeclarations(): IndexedDeclaration[] {
    return this.allDeclarations.filter((item) => item.declaration.fqn !== undefined)
  }

  methodCandidates(name: string): IndexedDeclaration[] {
    return this.methodsByName.get(name) ?? []
  }

  fieldCandidates(name: string): IndexedDeclaration[] {
    return this.fieldsByName.get(name) ?? []
  }

  typeCandidates(name: string): IndexedDeclaration[] {
    return this.typesBySimpleName.get(name) ?? []
  }

  fileImports(filePath: string): StubImport[] {
    return this.fileStubs.get(filePath)?.imports ?? []
  }

  private indexDeclaration(item: IndexedDeclaration): void {
    const declaration = item.declaration
    if (
      declaration.kind === 'class' ||
      declaration.kind === 'interface' ||
      declaration.kind === 'enum' ||
      declaration.kind === 'record' ||
      declaration.kind === 'annotation' ||
      declaration.kind === 'object' ||
      declaration.kind === 'trait' ||
      declaration.kind === 'typealias'
    ) {
      if (declaration.fqn) {
        pushMap(this.typesByFqn, declaration.fqn, item)
      }
      pushMap(this.typesBySimpleName, declaration.name, item)
      return
    }
    if (
      declaration.kind === 'method' ||
      declaration.kind === 'function' ||
      declaration.kind === 'constructor'
    ) {
      pushMap(this.methodsByName, declaration.name, item)
      return
    }
    if (
      declaration.kind === 'field' ||
      declaration.kind === 'property' ||
      declaration.kind === 'enumConstant'
    ) {
      pushMap(this.fieldsByName, declaration.name, item)
    }
  }

  private unindexDeclaration(item: IndexedDeclaration): void {
    const declaration = item.declaration
    if (declaration.fqn) {
      removeMap(this.typesByFqn, declaration.fqn, item)
    }
    removeMap(this.typesBySimpleName, declaration.name, item)
    removeMap(this.methodsByName, declaration.name, item)
    removeMap(this.fieldsByName, declaration.name, item)
  }
}
