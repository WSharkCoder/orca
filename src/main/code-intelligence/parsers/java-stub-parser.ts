import type { Tree } from 'web-tree-sitter'
import type { FileStub, StubDeclaration } from '../../../shared/code-intelligence/stubs/file-stub'
import { createTreeSitterText } from './tree-sitter-text'
import {
  JAVA_GRAMMAR_VERSION,
  TYPE_NODE_KINDS,
  compactText,
  type JavaParseMeta
} from './java-stub-support'
import { typeDeclaration } from './java-stub-members'

function packageNameFromTree(tree: Tree): string {
  const packageNode = tree.rootNode.namedChildren.find(
    (child) => child.type === 'package_declaration'
  )
  if (!packageNode) {
    return ''
  }
  const identifier = packageNode.namedChildren.find((child) => child.type === 'scoped_identifier')
  return compactText(
    identifier?.text ?? packageNode.text.replace(/^package\s+/, '').replace(';', '')
  )
}

function importsFromTree(tree: Tree): FileStub['imports'] {
  return tree.rootNode.namedChildren
    .filter((child) => child.type === 'import_declaration')
    .map((child) => {
      const text = child.text
      const isStatic = /\bimport\s+static\b/.test(text)
      const wildcard = child.namedChildren.some((node) => node.type === 'asterisk')
      const nameNode = child.namedChildren.find((node) => node.type === 'scoped_identifier')
      const importText = compactText(
        nameNode?.text ?? text.replace(/^import\s+(static\s+)?/, '').replace(/\s*;\s*$/, '')
      )
      return {
        text: wildcard ? `${importText}.*` : importText,
        static: isStatic,
        wildcard
      }
    })
}

export function parseJavaFileStub(tree: Tree, source: string, meta: JavaParseMeta): FileStub {
  const text = createTreeSitterText(source)
  const packageName = packageNameFromTree(tree)
  const declarations: StubDeclaration[] = []
  for (const child of tree.rootNode.namedChildren) {
    const type = TYPE_NODE_KINDS[child.type]
    if (type) {
      const declaration = typeDeclaration(child, text, meta.filePath, packageName, undefined)
      if (declaration) {
        declarations.push(declaration)
      }
    }
  }
  return {
    filePath: meta.filePath,
    language: 'java',
    packageName,
    imports: importsFromTree(tree),
    declarations,
    mtimeMs: meta.mtimeMs,
    size: meta.size,
    grammarVersion: JAVA_GRAMMAR_VERSION,
    parseStatus: tree.rootNode.hasError ? 'partial' : 'ok'
  }
}
