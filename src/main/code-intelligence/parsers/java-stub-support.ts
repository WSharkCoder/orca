import type { Node as TreeSitterNode } from 'web-tree-sitter'
import type {
  StubAnnotation,
  StubDeclaration,
  StubParameter
} from '../../../shared/code-intelligence/stubs/file-stub'
import type { CodeSymbolKind } from '../../../shared/code-intelligence/symbols/code-symbol'
import type { createTreeSitterText } from './tree-sitter-text'
import { nodeCodeRange, nodeNameCodeRange } from './tree-sitter-text'

export const JAVA_GRAMMAR_VERSION = 'java-0.26.5'

export type JavaParseMeta = {
  filePath: string
  mtimeMs: number
  size: number
}

export const TYPE_NODE_KINDS: Record<string, CodeSymbolKind> = {
  class_declaration: 'class',
  interface_declaration: 'interface',
  enum_declaration: 'enum',
  record_declaration: 'record',
  annotation_type_declaration: 'annotation'
}

export function compactText(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

function stripOuterParens(text: string): string {
  const trimmed = text.trim()
  return trimmed.startsWith('(') && trimmed.endsWith(')') ? trimmed.slice(1, -1) : trimmed
}

export function modifiersNode(node: TreeSitterNode): TreeSitterNode | null {
  return (
    node.childForFieldName('modifiers') ??
    node.namedChildren.find((child) => child.type === 'modifiers') ??
    null
  )
}

export function annotationsFromModifiers(modifiers: TreeSitterNode | null): StubAnnotation[] {
  if (!modifiers) {
    return []
  }
  return modifiers.children
    .filter((child) => child.type === 'annotation' || child.type === 'marker_annotation')
    .map((child) => {
      const name = child.childForFieldName('name') ?? child.namedChildren[0]
      const args = child.childForFieldName('arguments')
      return {
        name: compactText(name?.text ?? ''),
        argumentsText: args ? stripOuterParens(args.text) : undefined
      }
    })
    .filter((annotation) => annotation.name.length > 0)
}

export function modifiersFromModifiers(modifiers: TreeSitterNode | null): string[] {
  if (!modifiers) {
    return []
  }
  return modifiers.children
    .filter(
      (child) => !child.isNamed && child.type !== 'annotation' && child.type !== 'marker_annotation'
    )
    .map((child) => child.text.trim())
    .filter((text) => text.length > 0)
}

export function typeParametersFromNode(
  node: TreeSitterNode,
  text: ReturnType<typeof createTreeSitterText>
): StubParameter[] {
  const parameters = node.childForFieldName('parameters')
  if (!parameters) {
    return []
  }
  return parameters.namedChildren
    .filter((child) => child.type === 'formal_parameter' || child.type === 'spread_parameter')
    .map((child) => {
      const type = child.childForFieldName('type')
      const name = child.childForFieldName('name')
      const typeText = compactText(type?.text ?? child.namedChildren[0]?.text ?? '')
      const nameText = compactText(name?.text ?? child.namedChildren.at(-1)?.text ?? '')
      return {
        name: nameText,
        typeText: child.type === 'spread_parameter' ? `${typeText}...` : typeText,
        annotations: annotationsFromModifiers(modifiersNode(child)),
        range: nodeCodeRange(text, child),
        nameRange: nodeCodeRange(text, name ?? child)
      }
    })
    .filter((parameter) => parameter.name.length > 0)
}

export function supertypesFromNode(node: TreeSitterNode): string[] {
  const supertypes: string[] = []
  const superclass = node.childForFieldName('superclass')
  if (superclass) {
    supertypes.push(compactText(superclass.namedChildren.at(-1)?.text ?? superclass.text))
  }
  const interfaces = node.childForFieldName('interfaces')
  if (interfaces) {
    for (const child of interfaces.namedChildren) {
      if (child.type === 'type_list') {
        supertypes.push(...child.namedChildren.map((item) => compactText(item.text)))
      } else if (child.type === 'type_identifier' || child.type === 'generic_type') {
        supertypes.push(compactText(child.text))
      }
    }
  }
  return supertypes
}

function declarationId(
  filePath: string,
  kind: CodeSymbolKind,
  name: string,
  startIndex: number
): string {
  return `${filePath}#${kind}:${name}:${startIndex}`
}

export function createDeclaration(
  node: TreeSitterNode,
  kind: CodeSymbolKind,
  name: string,
  nameNode: TreeSitterNode | null,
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
