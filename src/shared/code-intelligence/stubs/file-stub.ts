import type { CodeRange } from '../symbols/code-location'
import type { CodeSymbolKind } from '../symbols/code-symbol'

export type StubLanguage = 'java' | 'kotlin' | 'groovy'

export type StubImport = {
  text: string
  static: boolean
  wildcard: boolean
  alias?: string
}

export type StubAnnotation = {
  name: string
  argumentsText?: string
}

export type StubParameter = {
  name: string
  typeText: string
  annotations?: StubAnnotation[]
  range?: CodeRange
  nameRange?: CodeRange
}

export type StubDeclaration = {
  id: string
  kind: CodeSymbolKind
  name: string
  fqn?: string
  ownerFqn?: string
  typeText?: string
  params?: StubParameter[]
  supertypes?: string[]
  initialized?: boolean
  annotations: StubAnnotation[]
  modifiers: string[]
  range: CodeRange
  nameRange: CodeRange
  children: StubDeclaration[]
}

export type FileStubOrigin = 'workspace' | 'dependency'

export type FileStub = {
  filePath: string
  language: StubLanguage
  origin?: FileStubOrigin
  packageName: string
  imports: StubImport[]
  declarations: StubDeclaration[]
  mtimeMs: number
  size: number
  grammarVersion: string
  parseStatus: 'ok' | 'partial'
}
