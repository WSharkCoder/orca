import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { Language, Parser, type Tree } from 'web-tree-sitter'
import type { StubLanguage } from '../../../shared/code-intelligence/stubs/file-stub'

export type TreeSitterWasmPaths = {
  runtime: string
  java: string
  kotlin: string
  groovy: string
}

const GRAMMAR_FILES: Record<StubLanguage, string> = {
  java: 'tree-sitter-java.wasm',
  kotlin: 'tree-sitter-kotlin.wasm',
  groovy: 'tree-sitter-groovy.wasm'
}

const PACKAGE_DIRS: Record<StubLanguage, string> = {
  java: '@lumis-sh/wasm-java',
  kotlin: '@lumis-sh/wasm-kotlin',
  groovy: '@lumis-sh/wasm-groovy'
}

function wasmDirHasGrammars(dir: string): boolean {
  return Object.values(GRAMMAR_FILES).every((file) => existsSync(join(dir, file)))
}

export function resolveTreeSitterWasmPaths(): TreeSitterWasmPaths {
  const override = process.env.ORCA_CODE_INTELLIGENCE_WASM_DIR
  if (override && wasmDirHasGrammars(override)) {
    return packedPaths(override)
  }
  const resourcesDir =
    typeof process.resourcesPath === 'string'
      ? join(process.resourcesPath, 'code-intelligence')
      : null
  if (resourcesDir && wasmDirHasGrammars(resourcesDir)) {
    return packedPaths(resourcesDir)
  }
  const nodeModules = join(process.cwd(), 'node_modules')
  return {
    runtime: join(nodeModules, 'web-tree-sitter', 'web-tree-sitter.wasm'),
    java: join(nodeModules, PACKAGE_DIRS.java, GRAMMAR_FILES.java),
    kotlin: join(nodeModules, PACKAGE_DIRS.kotlin, GRAMMAR_FILES.kotlin),
    groovy: join(nodeModules, PACKAGE_DIRS.groovy, GRAMMAR_FILES.groovy)
  }
}

function packedPaths(dir: string): TreeSitterWasmPaths {
  return {
    runtime: join(dir, 'web-tree-sitter.wasm'),
    java: join(dir, GRAMMAR_FILES.java),
    kotlin: join(dir, GRAMMAR_FILES.kotlin),
    groovy: join(dir, GRAMMAR_FILES.groovy)
  }
}

export class TreeSitterRuntime {
  private initialized: Promise<void> | null = null
  private readonly languages = new Map<StubLanguage, Promise<Language>>()
  private readonly parsers = new Map<StubLanguage, Parser>()

  constructor(private readonly paths: TreeSitterWasmPaths = resolveTreeSitterWasmPaths()) {}

  private ensureInitialized(): Promise<void> {
    this.initialized ??= Parser.init({ locateFile: () => this.paths.runtime }).catch((error) => {
      this.initialized = null
      throw error
    })
    return this.initialized
  }

  async loadLanguage(language: StubLanguage): Promise<Language> {
    await this.ensureInitialized()
    let pending = this.languages.get(language)
    if (!pending) {
      pending = Language.load(this.paths[language]).catch((error) => {
        this.languages.delete(language)
        throw error
      })
      this.languages.set(language, pending)
    }
    return pending
  }

  async parse(language: StubLanguage, source: string): Promise<Tree> {
    const grammar = await this.loadLanguage(language)
    let parser = this.parsers.get(language)
    if (!parser) {
      parser = new Parser()
      parser.setLanguage(grammar)
      this.parsers.set(language, parser)
    }
    const tree = parser.parse(source)
    if (!tree) {
      throw new Error(`tree-sitter returned no tree for ${language}`)
    }
    return tree
  }

  dispose(): void {
    for (const parser of this.parsers.values()) {
      parser.delete()
    }
    this.parsers.clear()
    this.languages.clear()
    this.initialized = null
  }
}
