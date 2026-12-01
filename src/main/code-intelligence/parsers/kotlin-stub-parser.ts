import type { Tree } from 'web-tree-sitter'
import type { FileStub, StubDeclaration } from '../../../shared/code-intelligence/stubs/file-stub'
import { createTreeSitterText } from './tree-sitter-text'
import {
  KOTLIN_GRAMMAR_VERSION,
  compactText,
  createDeclaration,
  userTypeText,
  type KotlinParseMeta
} from './kotlin-stub-support'
import { functionDeclaration, propertyDeclaration, typeDeclaration } from './kotlin-stub-members'

function packageNameFromTree(tree: Tree): string {
  const header = tree.rootNode.namedChildren.find((child) => child.type === 'package_header')
  if (!header) {
    return ''
  }
  const identifiers = header.namedChildren
    .flatMap((child) => (child.type === 'identifier' ? child.namedChildren : [child]))
    .filter((child) => child.type === 'simple_identifier')
    .map((child) => child.text.trim())
  return identifiers.join('.')
}

function importsFromTree(tree: Tree): FileStub['imports'] {
  const list = tree.rootNode.namedChildren.find((child) => child.type === 'import_list')
  if (!list) {
    return []
  }
  return list.namedChildren
    .filter((child) => child.type === 'import_header')
    .map((child) => {
      const text = child.text.replace(/^import\s+/, '').trim()
      const aliasMatch = /\bas\s+([A-Za-z_][A-Za-z0-9_]*)\s*$/.exec(text)
      const withoutAlias = aliasMatch ? text.slice(0, aliasMatch.index).trim() : text
      const wildcard = withoutAlias.endsWith('.*')
      return {
        text: withoutAlias,
        static: false,
        wildcard,
        alias: aliasMatch?.[1]
      }
    })
}

export function parseKotlinFileStub(tree: Tree, source: string, meta: KotlinParseMeta): FileStub {
  const text = createTreeSitterText(source)
  const packageName = packageNameFromTree(tree)
  const declarations: StubDeclaration[] = []
  for (const child of tree.rootNode.namedChildren) {
    if (child.type === 'class_declaration' || child.type === 'object_declaration') {
      const declaration = typeDeclaration(child, text, meta.filePath, packageName, undefined)
      if (declaration) {
        declarations.push(declaration)
      }
      continue
    }
    if (child.type === 'function_declaration') {
      const fn = functionDeclaration(child, text, meta.filePath, undefined, 'function')
      if (fn) {
        declarations.push(fn)
      }
      continue
    }
    if (child.type === 'property_declaration') {
      const property = propertyDeclaration(child, text, meta.filePath, undefined)
      if (property) {
        declarations.push(property)
      }
      continue
    }
    if (child.type === 'type_alias') {
      const nameNode = child.namedChildren.find((item) => item.type === 'type_identifier')
      const type = child.namedChildren.find((item) => item.type === 'user_type')
      const name = compactText(nameNode?.text ?? '')
      if (name) {
        declarations.push(
          createDeclaration(child, 'typealias', name, nameNode, text, meta.filePath, {
            typeText: userTypeText(type ?? null)
          })
        )
      }
    }
  }
  return {
    filePath: meta.filePath,
    language: 'kotlin',
    packageName,
    imports: importsFromTree(tree),
    declarations,
    mtimeMs: meta.mtimeMs,
    size: meta.size,
    grammarVersion: KOTLIN_GRAMMAR_VERSION,
    parseStatus: tree.rootNode.hasError ? 'partial' : 'ok'
  }
}
