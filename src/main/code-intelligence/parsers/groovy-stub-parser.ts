import type { Node as TreeSitterNode, Tree } from 'web-tree-sitter'
import type {
  FileStub,
  StubAnnotation,
  StubDeclaration,
  StubParameter
} from '../../../shared/code-intelligence/stubs/file-stub'
import type { CodeSymbolKind } from '../../../shared/code-intelligence/symbols/code-symbol'
import { createTreeSitterText, nodeCodeRange, nodeNameCodeRange } from './tree-sitter-text'

const GROOVY_GRAMMAR_VERSION = 'groovy-0.26.7'

type GroovyParseMeta = {
  filePath: string
  mtimeMs: number
  size: number
}

function compactText(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

function stripOuterParens(text: string): string {
  const trimmed = text.trim()
  return trimmed.startsWith('(') && trimmed.endsWith(')') ? trimmed.slice(1, -1) : trimmed
}

function annotationsFromNode(node: TreeSitterNode): StubAnnotation[] {
  return node.namedChildren
    .filter((child) => child.type === 'annotation')
    .map((child) => {
      const nameNode =
        child.namedChildren.find(
          (item) => item.type === 'identifier' || item.type === 'scoped_identifier'
        ) ?? child.descendantsOfType('identifier')[0]
      const args =
        child.namedChildren.find((item) => item.type === 'argument_list') ??
        child.descendantsOfType('argument_list')[0]
      return {
        name: compactText(nameNode?.text ?? ''),
        argumentsText: args ? stripOuterParens(args.text) : undefined
      }
    })
    .filter((annotation) => annotation.name.length > 0)
}

function modifiersFromNode(node: TreeSitterNode): string[] {
  return node.namedChildren
    .filter((child) => child.type === 'modifier')
    .map((child) => child.text.trim())
    .filter((text) => text.length > 0)
}

function declarationId(
  filePath: string,
  kind: CodeSymbolKind,
  name: string,
  startIndex: number
): string {
  return `${filePath}#${kind}:${name}:${startIndex}`
}

function createDeclaration(
  node: TreeSitterNode,
  kind: CodeSymbolKind,
  name: string,
  nameNode: TreeSitterNode | null | undefined,
  text: ReturnType<typeof createTreeSitterText>,
  filePath: string,
  extras: Partial<StubDeclaration> = {}
): StubDeclaration {
  return {
    id: declarationId(filePath, kind, name, node.startIndex),
    kind,
    name,
    annotations: [],
    modifiers: [],
    range: nodeCodeRange(text, node),
    nameRange: nodeNameCodeRange(text, node, nameNode),
    children: [],
    ...extras
  }
}

function parametersFromNode(
  node: TreeSitterNode,
  text: ReturnType<typeof createTreeSitterText>
): StubParameter[] {
  const parameters = node.namedChildren.find((child) => child.type === 'parameter_list')
  if (!parameters) {
    return []
  }
  return parameters.namedChildren
    .filter((child) => child.type === 'parameter')
    .map((parameter) => {
      const nameNode = parameter.childForFieldName('name') ?? parameter.namedChildren.at(-1)
      const type = parameter.childForFieldName('type') ?? parameter.namedChildren.at(0)
      return {
        name: compactText(nameNode?.text ?? ''),
        typeText: type && type !== nameNode ? compactText(type.text) : 'def',
        range: nodeCodeRange(text, parameter),
        nameRange: nodeCodeRange(text, nameNode ?? parameter)
      }
    })
    .filter((parameter) => parameter.name.length > 0)
}

function supertypesFromHeader(node: TreeSitterNode): string[] {
  const header = node.text.slice(0, Math.max(0, node.text.indexOf('{')))
  const supertypes: string[] = []
  const superclass = node.childForFieldName('superclass')
  if (superclass) {
    supertypes.push(compactText(superclass.text))
  }
  for (const match of header.matchAll(/\b(?:extends|implements)\s+([\w.$,\s<>?]+)/g)) {
    for (const item of match[1]!.split(',')) {
      const text = compactText(item)
      if (text && !supertypes.includes(text)) {
        supertypes.push(text)
      }
    }
  }
  return supertypes
}

function functionDeclaration(
  node: TreeSitterNode,
  text: ReturnType<typeof createTreeSitterText>,
  filePath: string,
  ownerFqn: string
): StubDeclaration | null {
  const nameNode = node.childForFieldName('function') ?? node.namedChildren[1]
  const name = compactText(nameNode?.text ?? '')
  if (!name) {
    return null
  }
  const type = node.childForFieldName('type')
  return createDeclaration(node, 'method', name, nameNode, text, filePath, {
    ownerFqn,
    typeText: type ? compactText(type.text) : 'def',
    params: parametersFromNode(node, text),
    annotations: annotationsFromNode(node),
    modifiers: modifiersFromNode(node)
  })
}

function fieldDeclaration(
  node: TreeSitterNode,
  text: ReturnType<typeof createTreeSitterText>,
  filePath: string,
  ownerFqn: string
): StubDeclaration | null {
  const nameNode = node.childForFieldName('name') ?? node.namedChildren.at(-1)
  const name = compactText(nameNode?.text ?? '')
  if (!name) {
    return null
  }
  const type = node.childForFieldName('type')
  return createDeclaration(node, 'field', name, nameNode, text, filePath, {
    ownerFqn,
    typeText: type ? compactText(type.text) : 'def',
    annotations: annotationsFromNode(node),
    modifiers: modifiersFromNode(node)
  })
}

function classDeclaration(
  node: TreeSitterNode,
  text: ReturnType<typeof createTreeSitterText>,
  filePath: string,
  packageName: string,
  ownerFqn: string | undefined
): StubDeclaration | null {
  const nameNode = node.childForFieldName('name')
  const name = compactText(nameNode?.text ?? '')
  if (!name) {
    return null
  }
  const fqn = ownerFqn ? `${ownerFqn}.${name}` : packageName ? `${packageName}.${name}` : name
  const declaration = createDeclaration(node, 'class', name, nameNode, text, filePath, {
    fqn,
    ownerFqn,
    annotations: annotationsFromNode(node),
    modifiers: modifiersFromNode(node),
    supertypes: supertypesFromHeader(node)
  })
  declaration.children = bodyDeclarations(node, text, filePath, fqn)
  return declaration
}

function bodyDeclarations(
  node: TreeSitterNode,
  text: ReturnType<typeof createTreeSitterText>,
  filePath: string,
  ownerFqn: string
): StubDeclaration[] {
  const body = node.childForFieldName('body')
  if (!body) {
    return []
  }
  const declarations: StubDeclaration[] = []
  for (const child of body.namedChildren) {
    if (child.type === 'class_definition') {
      const nested = classDeclaration(child, text, filePath, '', ownerFqn)
      if (nested) {
        declarations.push(nested)
      }
      continue
    }
    if (child.type === 'declaration') {
      const field = fieldDeclaration(child, text, filePath, ownerFqn)
      if (field) {
        declarations.push(field)
      }
      continue
    }
    if (child.type === 'function_definition') {
      const method = functionDeclaration(child, text, filePath, ownerFqn)
      if (method) {
        declarations.push(method)
      }
    }
  }
  return declarations
}

function packageNameFromTree(tree: Tree): string {
  const packageNode = tree.rootNode.namedChildren.find((child) => child.type === 'groovy_package')
  if (!packageNode) {
    return ''
  }
  return compactText(packageNode.namedChildren[0]?.text ?? '')
}

function importsFromTree(tree: Tree): FileStub['imports'] {
  return tree.rootNode.namedChildren
    .filter((child) => child.type === 'groovy_import')
    .map((child) => {
      const text = child.text
      const isStatic = /\bimport\s+static\b/.test(text)
      const withoutKeyword = compactText(
        text.replace(/^import\s+(static\s+)?/, '').replace(/\s*;?\s*$/, '')
      )
      const wildcard = withoutKeyword.endsWith('.*')
      return {
        text: withoutKeyword,
        static: isStatic,
        wildcard
      }
    })
}

export function parseGroovyFileStub(tree: Tree, source: string, meta: GroovyParseMeta): FileStub {
  const text = createTreeSitterText(source)
  const packageName = packageNameFromTree(tree)
  const declarations: StubDeclaration[] = []
  for (const child of tree.rootNode.namedChildren) {
    if (child.type === 'class_definition') {
      const declaration = classDeclaration(child, text, meta.filePath, packageName, undefined)
      if (declaration) {
        declarations.push(declaration)
      }
      continue
    }
    if (child.type === 'function_definition') {
      const method = functionDeclaration(child, text, meta.filePath, packageName)
      if (method) {
        declarations.push(method)
      }
      continue
    }
  }
  return {
    filePath: meta.filePath,
    language: 'groovy',
    packageName,
    imports: importsFromTree(tree),
    declarations,
    mtimeMs: meta.mtimeMs,
    size: meta.size,
    grammarVersion: GROOVY_GRAMMAR_VERSION,
    parseStatus: tree.rootNode.hasError ? 'partial' : 'ok'
  }
}
