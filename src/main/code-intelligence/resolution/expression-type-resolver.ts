import type { Node as TreeSitterNode } from 'web-tree-sitter'
import {
  fieldTypeText,
  inferIdentifierType,
  resolveTypeText,
  typeFqnOf,
  type ResolutionContext
} from './resolution-context'

export function inferNodeType(
  context: ResolutionContext,
  node: TreeSitterNode | null
): string | undefined {
  if (!node) {
    return context.enclosingType?.fqn
  }
  if (node.type === 'this' || node.type === 'this_expression') {
    return context.enclosingType?.fqn
  }
  if (node.type === 'super') {
    const supertype = context.enclosingType?.supertypes?.[0]
    return supertype ? typeFqnOf(resolveTypeText(context, supertype)) : undefined
  }
  if (
    node.type === 'identifier' ||
    node.type === 'simple_identifier' ||
    node.type === 'field_identifier'
  ) {
    const typeText = inferIdentifierType(context, node.text.trim())
    return typeText ? (typeFqnOf(resolveTypeText(context, typeText)) ?? typeText) : undefined
  }
  if (node.type === 'parenthesized_expression' || node.type === 'argument_list') {
    return inferNodeType(context, node.namedChildren[0] ?? null)
  }
  if (node.type === 'field_access') {
    const object = node.childForFieldName('object')
    const field = node.childForFieldName('field')
    if (!field) {
      return undefined
    }
    const receiverType = inferNodeType(context, object)
    if (!receiverType) {
      return undefined
    }
    const fieldType = fieldTypeText(context, receiverType, field.text.trim())
    return fieldType ? typeFqnOf(resolveTypeText(context, fieldType)) : undefined
  }
  if (node.type === 'navigation_expression') {
    const children = node.namedChildren
    const receiver = children[0] ?? null
    const suffix = children.at(-1)
    const name =
      suffix?.type === 'navigation_suffix'
        ? suffix.namedChildren.find((child) => child.type === 'simple_identifier')?.text.trim()
        : suffix?.text.trim()
    if (!name) {
      return undefined
    }
    const receiverType = inferNodeType(context, receiver)
    const fieldType = receiverType ? fieldTypeText(context, receiverType, name) : undefined
    return fieldType ? typeFqnOf(resolveTypeText(context, fieldType)) : undefined
  }
  if (node.type === 'dotted_identifier') {
    const parts = node.text.trim().split('.')
    const name = parts.at(-1) ?? ''
    const receiverType = parts.length > 1 ? inferIdentifierType(context, parts[0]!) : undefined
    const resolvedReceiver = receiverType
      ? (typeFqnOf(resolveTypeText(context, receiverType)) ?? receiverType)
      : undefined
    const fieldType = resolvedReceiver ? fieldTypeText(context, resolvedReceiver, name) : undefined
    return fieldType ? typeFqnOf(resolveTypeText(context, fieldType)) : undefined
  }
  if (node.type === 'object_creation_expression') {
    const type = node.childForFieldName('type')
    return type ? typeFqnOf(resolveTypeText(context, type.text)) : undefined
  }
  if (node.type === 'cast_expression') {
    const type = node.childForFieldName('type')
    return type ? typeFqnOf(resolveTypeText(context, type.text)) : undefined
  }
  if (node.type === 'method_invocation' || node.type === 'call_expression') {
    return inferMethodReturnType(context, node)
  }
  if (node.type === 'array_access') {
    const arrayType = inferNodeType(context, node.namedChildren[0] ?? null)
    return arrayType?.replace(/\[\]$/, '')
  }
  return undefined
}

function methodNameOf(node: TreeSitterNode): string {
  if (node.type === 'method_invocation') {
    return node.childForFieldName('name')?.text.trim() ?? ''
  }
  const navigation = node.namedChildren.find((child) => child.type === 'navigation_expression')
  if (navigation) {
    const suffix = navigation.namedChildren.at(-1)
    return (
      suffix?.namedChildren.find((child) => child.type === 'simple_identifier')?.text.trim() ?? ''
    )
  }
  return node.namedChildren.find((child) => child.type === 'simple_identifier')?.text.trim() ?? ''
}

function inferMethodReturnType(
  context: ResolutionContext,
  node: TreeSitterNode
): string | undefined {
  const name = methodNameOf(node)
  if (!name) {
    return undefined
  }
  const receiver =
    node.type === 'method_invocation'
      ? node.childForFieldName('object')
      : (node.namedChildren.find((child) => child.type === 'navigation_expression')
          ?.namedChildren[0] ?? null)
  const receiverType = receiver ? inferNodeType(context, receiver) : context.enclosingType?.fqn
  let candidates = context.index.findMethods(receiverType, name)
  if (candidates.length === 0) {
    candidates = context.index.methodCandidates(name)
  }
  const declaration = candidates.find((item) => item.declaration.typeText)
  return declaration?.declaration.typeText
    ? typeFqnOf(resolveTypeText(context, declaration.declaration.typeText))
    : undefined
}
