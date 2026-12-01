import type { Node as TreeSitterNode } from 'web-tree-sitter'
import type {
  StubAnnotation,
  StubDeclaration
} from '../../../shared/code-intelligence/stubs/file-stub'
import type { createTreeSitterText } from './tree-sitter-text'
import {
  TYPE_NODE_KINDS,
  annotationsFromModifiers,
  compactText,
  createDeclaration,
  modifiersFromModifiers,
  modifiersNode,
  supertypesFromNode,
  typeParametersFromNode
} from './java-stub-support'

function fieldDeclarations(
  node: TreeSitterNode,
  text: ReturnType<typeof createTreeSitterText>,
  filePath: string,
  ownerFqn: string,
  modifiers: string[],
  annotations: StubAnnotation[]
): StubDeclaration[] {
  const type = node.childForFieldName('type')
  const typeText = compactText(type?.text ?? '')
  return node.namedChildren
    .filter((child) => child.type === 'variable_declarator')
    .map((declarator) => {
      const nameNode = declarator.childForFieldName('name')
      const name = compactText(nameNode?.text ?? '')
      return createDeclaration(declarator, 'field', name, nameNode, text, filePath, {
        ownerFqn,
        typeText,
        annotations,
        modifiers,
        initialized: declarator.childForFieldName('value') !== null
      })
    })
    .filter((declaration) => declaration.name.length > 0)
}

function methodDeclaration(
  node: TreeSitterNode,
  text: ReturnType<typeof createTreeSitterText>,
  filePath: string,
  ownerFqn: string,
  kind: 'method' | 'constructor'
): StubDeclaration | null {
  const nameNode = node.childForFieldName('name')
  const name = compactText(nameNode?.text ?? '')
  if (!name) {
    return null
  }
  const modifiers = modifiersNode(node)
  const type = node.childForFieldName('type')
  return createDeclaration(node, kind, name, nameNode, text, filePath, {
    ownerFqn,
    typeText: kind === 'method' ? compactText(type?.text ?? '') : undefined,
    params: typeParametersFromNode(node, text),
    annotations: annotationsFromModifiers(modifiers),
    modifiers: modifiersFromModifiers(modifiers)
  })
}

export function typeDeclaration(
  node: TreeSitterNode,
  text: ReturnType<typeof createTreeSitterText>,
  filePath: string,
  packageName: string,
  ownerFqn: string | undefined
): StubDeclaration | null {
  const kind = TYPE_NODE_KINDS[node.type]
  const nameNode = node.childForFieldName('name')
  const name = compactText(nameNode?.text ?? '')
  if (!kind || !name) {
    return null
  }
  const fqn = ownerFqn ? `${ownerFqn}.${name}` : packageName ? `${packageName}.${name}` : name
  const modifiers = modifiersNode(node)
  const declaration = createDeclaration(node, kind, name, nameNode, text, filePath, {
    fqn,
    ownerFqn,
    annotations: annotationsFromModifiers(modifiers),
    modifiers: modifiersFromModifiers(modifiers),
    supertypes: supertypesFromNode(node)
  })
  declaration.children = bodyDeclarations(node, text, filePath, fqn)
  return declaration
}

function recordComponents(
  node: TreeSitterNode,
  text: ReturnType<typeof createTreeSitterText>,
  filePath: string,
  ownerFqn: string
): StubDeclaration[] {
  const parameters = node.childForFieldName('parameters')
  if (!parameters) {
    return []
  }
  return parameters.namedChildren
    .filter((child) => child.type === 'formal_parameter')
    .map((child) => {
      const nameNode = child.childForFieldName('name')
      const type = child.childForFieldName('type')
      const name = compactText(nameNode?.text ?? '')
      const modifiers = modifiersNode(child)
      return createDeclaration(child, 'property', name, nameNode, text, filePath, {
        ownerFqn,
        typeText: compactText(type?.text ?? ''),
        annotations: annotationsFromModifiers(modifiers),
        modifiers: modifiersFromModifiers(modifiers)
      })
    })
}

function bodyDeclarations(
  node: TreeSitterNode,
  text: ReturnType<typeof createTreeSitterText>,
  filePath: string,
  ownerFqn: string
): StubDeclaration[] {
  const declarations: StubDeclaration[] = []
  if (node.type === 'record_declaration') {
    declarations.push(...recordComponents(node, text, filePath, ownerFqn))
  }
  const body =
    node.childForFieldName('body') ??
    node.namedChildren.find((child) =>
      ['class_body', 'interface_body', 'enum_body', 'annotation_type_body'].includes(child.type)
    )
  if (!body) {
    return declarations
  }
  const visit = (container: TreeSitterNode): void => {
    for (const child of container.namedChildren) {
      const typeKind = TYPE_NODE_KINDS[child.type]
      if (typeKind) {
        const nested = typeDeclaration(child, text, filePath, '', ownerFqn)
        if (nested) {
          declarations.push(nested)
        }
        continue
      }
      if (child.type === 'field_declaration') {
        const modifiers = modifiersNode(child)
        declarations.push(
          ...fieldDeclarations(
            child,
            text,
            filePath,
            ownerFqn,
            modifiersFromModifiers(modifiers),
            annotationsFromModifiers(modifiers)
          )
        )
        continue
      }
      if (
        child.type === 'method_declaration' ||
        child.type === 'constructor_declaration' ||
        child.type === 'compact_constructor_declaration'
      ) {
        const method = methodDeclaration(
          child,
          text,
          filePath,
          ownerFqn,
          child.type === 'method_declaration' ? 'method' : 'constructor'
        )
        if (method) {
          declarations.push(method)
        }
        continue
      }
      if (child.type === 'enum_constant') {
        const nameNode = child.childForFieldName('name')
        const name = compactText(nameNode?.text ?? '')
        declarations.push(
          createDeclaration(child, 'enumConstant', name, nameNode, text, filePath, {
            ownerFqn
          })
        )
        continue
      }
      if (child.type === 'annotation_type_element_declaration') {
        const nameNode = child.childForFieldName('name')
        const method = createDeclaration(
          child,
          'method',
          compactText(nameNode?.text ?? ''),
          nameNode,
          text,
          filePath,
          {
            ownerFqn,
            annotations: [],
            modifiers: [],
            params: []
          }
        )
        declarations.push(method)
        continue
      }
      if (
        child.type === 'class_body' ||
        child.type === 'interface_body' ||
        child.type === 'enum_body' ||
        child.type === 'enum_body_declarations' ||
        child.type === 'annotation_type_body'
      ) {
        visit(child)
      }
    }
  }
  visit(body)
  return declarations
}
