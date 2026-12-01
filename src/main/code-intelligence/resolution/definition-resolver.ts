import type { Node as TreeSitterNode, Tree } from 'web-tree-sitter'
import type { ResolveResult } from '../../../shared/code-intelligence/symbols/code-reference'
import type { StubLanguage } from '../../../shared/code-intelligence/stubs/file-stub'
import type { CodePosition } from '../../../shared/code-intelligence/protocol/code-intelligence-protocol'
import type { IndexedDeclaration, WorkspaceSymbolIndex } from '../indexing/workspace-symbol-index'
import { inferNodeType } from './expression-type-resolver'
function nodeText(node: TreeSitterNode | null | undefined): string {
  return node?.text.trim() ?? ''
}

import {
  buildResolutionContext,
  declarationLocation,
  findIdentifierNode,
  isInside,
  localByName,
  localLocation,
  resolveTypeText,
  result,
  type ResolutionContext
} from './resolution-context'

function filterByArity(
  candidates: IndexedDeclaration[],
  argumentCount: number | undefined
): IndexedDeclaration[] {
  if (argumentCount === undefined) {
    return candidates
  }
  return candidates.filter((candidate) => {
    const params = candidate.declaration.params ?? []
    return params.length === argumentCount || params.some((param) => param.typeText.endsWith('...'))
  })
}

function resolveMethodCall(
  context: ResolutionContext,
  receiverTypeFqn: string | undefined,
  name: string,
  argumentCount?: number
): ResolveResult {
  const directCandidates = context.index.findMethods(receiverTypeFqn, name)
  const candidates =
    directCandidates.length === 0
      ? filterByArity(context.index.methodCandidates(name), argumentCount)
      : filterByArity(directCandidates, argumentCount)
  if (candidates.length === 0) {
    return { status: 'not-found', targets: [], reason: 'not-found' }
  }
  return result(
    candidates.map(declarationLocation),
    receiverTypeFqn ? 'overload' : 'unknown-receiver'
  )
}

function resolveFieldAccess(
  context: ResolutionContext,
  receiverTypeFqn: string | undefined,
  name: string
): ResolveResult {
  let candidates = context.index.findFields(receiverTypeFqn, name)
  if (candidates.length === 0) {
    candidates = context.index.fieldCandidates(name)
  }
  return result(
    candidates.map(declarationLocation),
    receiverTypeFqn ? 'ambiguous' : 'unknown-receiver'
  )
}

function resolveMethodNode(context: ResolutionContext, node: TreeSitterNode): ResolveResult {
  if (node.type === 'method_invocation') {
    const nameNode = node.childForFieldName('name')
    const object = node.childForFieldName('object')
    const args = node.childForFieldName('arguments')
    const receiverType = object ? inferNodeType(context, object) : context.enclosingType?.fqn
    return resolveMethodCall(context, receiverType, nodeText(nameNode), args?.namedChildren.length)
  }
  if (node.type === 'call_expression') {
    const navigation = node.namedChildren.find((child) => child.type === 'navigation_expression')
    const args = node.namedChildren.find((child) => child.type === 'call_suffix')
    const argumentCount = args?.descendantsOfType('value_argument').length
    if (navigation) {
      const suffix = navigation.namedChildren.at(-1)
      const name =
        suffix?.type === 'navigation_suffix'
          ? (suffix.namedChildren
              .find((child) => child.type === 'simple_identifier')
              ?.text.trim() ?? '')
          : ''
      const receiver = navigation.namedChildren[0] ?? null
      return resolveMethodCall(context, inferNodeType(context, receiver), name, argumentCount)
    }
    const nameNode = node.namedChildren.find((child) => child.type === 'simple_identifier')
    return resolveMethodCall(context, context.enclosingType?.fqn, nodeText(nameNode), argumentCount)
  }
  if (node.type === 'function_call') {
    const functionNode = node.childForFieldName('function') ?? node.namedChildren[0]
    const text = nodeText(functionNode)
    const name = text.split('.').at(-1) ?? text
    const receiverType =
      text.includes('.') && functionNode?.type === 'dotted_identifier'
        ? inferNodeType(context, functionNode.namedChildren[0] ?? null)
        : context.enclosingType?.fqn
    return resolveMethodCall(context, receiverType, name)
  }
  return { status: 'not-found', targets: [], reason: 'not-found' }
}

function resolveTypeNode(context: ResolutionContext, node: TreeSitterNode): ResolveResult {
  const candidates = resolveTypeText(context, node.text)
  return result(
    candidates.map(declarationLocation),
    candidates.length > 1 ? 'ambiguous' : undefined
  )
}

function resolveBareIdentifier(context: ResolutionContext, name: string): ResolveResult {
  const local = localByName(context, name)
  if (local) {
    return { status: 'resolved', targets: [localLocation(local.range, context.stub.filePath)] }
  }
  if (context.enclosingType?.fqn) {
    const fields = context.index.findFields(context.enclosingType.fqn, name)
    if (fields.length > 0) {
      return result(fields.map(declarationLocation), fields.length > 1 ? 'ambiguous' : undefined)
    }
  }
  const types = resolveTypeText(context, name)
  if (types.length > 0) {
    return result(types.map(declarationLocation), types.length > 1 ? 'ambiguous' : undefined)
  }
  return { status: 'not-found', targets: [], reason: 'not-found' }
}

function containsNode(container: TreeSitterNode | null | undefined, node: TreeSitterNode): boolean {
  return (
    container !== null &&
    container !== undefined &&
    node.startIndex >= container.startIndex &&
    node.endIndex <= container.endIndex
  )
}

function isMethodNameNode(
  node: TreeSitterNode,
  methodNode: TreeSitterNode,
  language: StubLanguage
): boolean {
  if (methodNode.type === 'method_invocation') {
    return containsNode(methodNode.childForFieldName('name'), node)
  }
  if (methodNode.type === 'call_expression') {
    const navigation = methodNode.namedChildren.find(
      (child) => child.type === 'navigation_expression'
    )
    if (navigation) {
      return containsNode(navigation.namedChildren.at(-1), node)
    }
    return containsNode(
      methodNode.namedChildren.find((child) => child.type === 'simple_identifier'),
      node
    )
  }
  if (methodNode.type === 'function_call') {
    return containsNode(methodNode.childForFieldName('function'), node)
  }
  void language
  return false
}

function resolveFromNode(context: ResolutionContext, node: TreeSitterNode): ResolveResult {
  const methodNode = isInside(
    node,
    new Set(['method_invocation', 'call_expression', 'function_call'])
  )
  if (methodNode && isMethodNameNode(node, methodNode, context.stub.language)) {
    return resolveMethodNode(context, methodNode)
  }
  const fieldAccess = isInside(node, new Set(['field_access']))
  if (fieldAccess) {
    const field = fieldAccess.childForFieldName('field')
    if (field && (field === node || field.startIndex <= node.startIndex)) {
      return resolveFieldAccess(
        context,
        inferNodeType(context, fieldAccess.childForFieldName('object')),
        nodeText(field)
      )
    }
  }
  const navigation = isInside(node, new Set(['navigation_expression']))
  if (navigation && node.type === 'simple_identifier') {
    const name = node.text.trim()
    const receiver = navigation.namedChildren[0] ?? null
    if (receiver !== node) {
      return resolveFieldAccess(context, inferNodeType(context, receiver), name)
    }
  }
  const creation = isInside(node, new Set(['object_creation_expression']))
  if (creation) {
    return resolveTypeNode(context, creation.childForFieldName('type') ?? node)
  }
  if (
    node.type === 'type_identifier' ||
    node.type === 'scoped_type_identifier' ||
    node.type === 'user_type'
  ) {
    return resolveTypeNode(context, node)
  }
  const annotation = isInside(node, new Set(['annotation', 'marker_annotation']))
  if (annotation) {
    const nameNode =
      annotation.childForFieldName('name') ??
      annotation.namedChildren.find(
        (child) => child.type === 'identifier' || child.type === 'user_type'
      ) ??
      node
    return resolveTypeNode(context, nameNode)
  }
  return resolveBareIdentifier(context, node.text.trim())
}

export function resolveDefinition(
  index: WorkspaceSymbolIndex,
  language: StubLanguage,
  filePath: string,
  source: string,
  tree: Tree,
  position: CodePosition
): ResolveResult {
  const built = buildResolutionContext(index, language, filePath, source, tree, position)
  if (!built) {
    return { status: 'not-found', targets: [], reason: 'not-found' }
  }
  const node = findIdentifierNode(tree, built.text, position)
  if (!node) {
    return { status: 'not-found', targets: [], reason: 'not-found' }
  }
  return resolveFromNode(built.context, node)
}
