import type { Node as TreeSitterNode } from 'web-tree-sitter'
import type {
  StubAnnotation,
  StubDeclaration,
  StubParameter
} from '../../../shared/code-intelligence/stubs/file-stub'
import type { CodeSymbolKind } from '../../../shared/code-intelligence/symbols/code-symbol'
import type { createTreeSitterText } from './tree-sitter-text'
import { nodeCodeRange, nodeNameCodeRange } from './tree-sitter-text'

export const KOTLIN_GRAMMAR_VERSION = 'kotlin-0.26.7'

export type KotlinParseMeta = {
  filePath: string
  mtimeMs: number
  size: number
}

export function compactText(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

export function stripOuterParens(text: string): string {
  const trimmed = text.trim()
  return trimmed.startsWith('(') && trimmed.endsWith(')') ? trimmed.slice(1, -1) : trimmed
}

export function modifiersNode(node: TreeSitterNode): TreeSitterNode | null {
  return node.namedChildren.find((child) => child.type === 'modifiers') ?? null
}

export function annotationsFromModifiers(modifiers: TreeSitterNode | null): StubAnnotation[] {
  if (!modifiers) {
    return []
  }
  return modifiers.namedChildren
    .filter((child) => child.type === 'annotation')
    .map((child) => {
      const type = child.descendantsOfType('user_type')[0]
      const args = child.descendantsOfType('value_arguments')[0]
      return {
        name: compactText(type?.text ?? ''),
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
    .filter((child) => child.type !== 'annotation' && child.type !== 'marker_annotation')
    .map((child) => child.text.trim())
    .filter((text) => text.length > 0)
}

export function userTypeText(node: TreeSitterNode | null | undefined): string {
  if (!node) {
    return ''
  }
  return compactText(
    node.namedChildren
      .filter((child) => child.type === 'type_identifier' || child.type === 'user_type')
      .map((child) => child.text)
      .join('.') || node.text
  )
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

export function classKind(node: TreeSitterNode): CodeSymbolKind {
  const text = node.text
  if (/^\s*(?:public|private|internal|protected)?\s*interface\b/.test(text)) {
    return 'interface'
  }
  if (
    /\benum\s+class\b/.test(text) ||
    node.namedChildren.some((child) => child.type === 'enum_class_body')
  ) {
    return 'enum'
  }
  if (/\bannotation\s+class\b/.test(text)) {
    return 'annotation'
  }
  return 'class'
}

export function classNameNode(node: TreeSitterNode): TreeSitterNode | null {
  return (
    node.namedChildren.find((child) => child.type === 'type_identifier') ??
    node.childForFieldName('name')
  )
}

export function classParameters(node: TreeSitterNode): TreeSitterNode[] {
  const constructor = node.namedChildren.find((child) => child.type === 'primary_constructor')
  if (!constructor) {
    return []
  }
  return constructor.namedChildren.filter((child) => child.type === 'class_parameter')
}

export function constructorParams(
  node: TreeSitterNode,
  text: ReturnType<typeof createTreeSitterText>
): {
  params: StubParameter[]
  annotations: Map<string, StubAnnotation[]>
} {
  const params: StubParameter[] = []
  const annotations = new Map<string, StubAnnotation[]>()
  for (const parameter of classParameters(node)) {
    const nameNode = parameter.namedChildren.find((child) => child.type === 'simple_identifier')
    const type = parameter.namedChildren.find((child) => child.type === 'user_type')
    const name = compactText(nameNode?.text ?? '')
    if (!name) {
      continue
    }
    const parameterAnnotations = annotationsFromModifiers(modifiersNode(parameter))
    params.push({
      name,
      typeText: userTypeText(type),
      annotations: parameterAnnotations,
      range: nodeCodeRange(text, parameter),
      nameRange: nodeCodeRange(text, nameNode ?? parameter)
    })
    annotations.set(name, parameterAnnotations)
  }
  return { params, annotations }
}
