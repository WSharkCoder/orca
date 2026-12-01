import type { Node as TreeSitterNode } from 'web-tree-sitter'
import type {
  StubDeclaration,
  StubParameter
} from '../../../shared/code-intelligence/stubs/file-stub'
import type { createTreeSitterText } from './tree-sitter-text'
import { nodeCodeRange } from './tree-sitter-text'
import {
  annotationsFromModifiers,
  classKind,
  classNameNode,
  classParameters,
  compactText,
  constructorParams,
  createDeclaration,
  modifiersFromModifiers,
  modifiersNode,
  userTypeText
} from './kotlin-stub-support'

export function functionDeclaration(
  node: TreeSitterNode,
  text: ReturnType<typeof createTreeSitterText>,
  filePath: string,
  ownerFqn: string | undefined,
  kind: 'method' | 'function'
): StubDeclaration | null {
  const nameNode = node.namedChildren.find((child) => child.type === 'simple_identifier')
  const name = compactText(nameNode?.text ?? '')
  if (!name) {
    return null
  }
  const parametersNode = node.namedChildren.find(
    (child) => child.type === 'function_value_parameters'
  )
  const params: StubParameter[] =
    parametersNode?.namedChildren
      .filter((child) => child.type === 'parameter')
      .map((parameter) => {
        const parameterName = compactText(
          parameter.namedChildren.find((child) => child.type === 'simple_identifier')?.text ?? ''
        )
        const type = parameter.namedChildren.find((child) => child.type === 'user_type')
        return {
          name: parameterName,
          typeText: userTypeText(type),
          annotations: annotationsFromModifiers(modifiersNode(parameter)),
          range: nodeCodeRange(text, parameter),
          nameRange: nodeCodeRange(
            text,
            parameter.namedChildren.find((child) => child.type === 'simple_identifier') ?? parameter
          )
        }
      })
      .filter((parameter) => parameter.name.length > 0) ?? []
  const returnType = node.namedChildren.findLast((child) => child.type === 'user_type')
  const modifiers = modifiersNode(node)
  return createDeclaration(node, kind, name, nameNode, text, filePath, {
    ownerFqn,
    typeText: userTypeText(returnType ?? null),
    params,
    annotations: annotationsFromModifiers(modifiers),
    modifiers: modifiersFromModifiers(modifiers)
  })
}

export function propertyDeclaration(
  node: TreeSitterNode,
  text: ReturnType<typeof createTreeSitterText>,
  filePath: string,
  ownerFqn: string | undefined
): StubDeclaration | null {
  const variable = node.namedChildren.find((child) => child.type === 'variable_declaration')
  const nameNode = variable?.namedChildren.find((child) => child.type === 'simple_identifier')
  const name = compactText(nameNode?.text ?? '')
  if (!variable || !name) {
    return null
  }
  const type = variable.namedChildren.find((child) => child.type === 'user_type')
  const modifiers = modifiersNode(node)
  return createDeclaration(node, 'property', name, nameNode, text, filePath, {
    ownerFqn,
    typeText: userTypeText(type ?? null),
    annotations: annotationsFromModifiers(modifiers),
    modifiers: modifiersFromModifiers(modifiers)
  })
}

function supertypesFromNode(node: TreeSitterNode): string[] {
  return node.namedChildren
    .filter((child) => child.type === 'delegation_specifier')
    .map((child) => {
      const type = child.namedChildren.find(
        (item) =>
          item.type === 'user_type' ||
          item.type === 'constructor_invocation' ||
          item.type === 'type_identifier'
      )
      if (type?.type === 'constructor_invocation') {
        return compactText(
          type.namedChildren.find((item) => item.type === 'user_type')?.text ?? type.text
        )
      }
      return compactText(type?.text ?? child.text)
    })
    .filter((text) => text.length > 0)
}

export function typeDeclaration(
  node: TreeSitterNode,
  text: ReturnType<typeof createTreeSitterText>,
  filePath: string,
  packageName: string,
  ownerFqn: string | undefined
): StubDeclaration | null {
  const nameNode = classNameNode(node)
  const name = compactText(nameNode?.text ?? '')
  if (!name) {
    return null
  }
  const kind = node.type === 'object_declaration' ? 'object' : classKind(node)
  const fqn = ownerFqn ? `${ownerFqn}.${name}` : packageName ? `${packageName}.${name}` : name
  const modifiers = modifiersNode(node)
  const { params } = constructorParams(node, text)
  const declaration = createDeclaration(node, kind, name, nameNode, text, filePath, {
    fqn,
    ownerFqn,
    params,
    annotations: annotationsFromModifiers(modifiers),
    modifiers: modifiersFromModifiers(modifiers),
    supertypes: supertypesFromNode(node)
  })
  const constructorProperties: StubDeclaration[] = []
  const constructor = constructorParams(node, text)
  for (const parameter of constructor.params) {
    const parameterNode = classParameters(node).find((item) =>
      item.namedChildren.some(
        (child) => child.type === 'simple_identifier' && child.text.trim() === parameter.name
      )
    )
    if (!parameterNode) {
      continue
    }
    const bindingKind = parameterNode.namedChildren.find(
      (child) => child.type === 'binding_pattern_kind'
    )
    if (!bindingKind) {
      continue
    }
    const propertyNameNode = parameterNode.namedChildren.find(
      (child) => child.type === 'simple_identifier'
    )
    constructorProperties.push(
      createDeclaration(
        parameterNode,
        'property',
        parameter.name,
        propertyNameNode,
        text,
        filePath,
        {
          ownerFqn: fqn,
          typeText: parameter.typeText,
          annotations: constructor.annotations.get(parameter.name) ?? [],
          modifiers: modifiersFromModifiers(modifiersNode(parameterNode))
        }
      )
    )
  }
  declaration.children = [...constructorProperties, ...bodyDeclarations(node, text, filePath, fqn)]
  return declaration
}

export function bodyDeclarations(
  node: TreeSitterNode,
  text: ReturnType<typeof createTreeSitterText>,
  filePath: string,
  ownerFqn: string
): StubDeclaration[] {
  const body = node.namedChildren.find(
    (child) => child.type === 'class_body' || child.type === 'enum_class_body'
  )
  if (!body) {
    return []
  }
  const declarations: StubDeclaration[] = []
  for (const child of body.namedChildren) {
    if (child.type === 'function_declaration') {
      const fn = functionDeclaration(child, text, filePath, ownerFqn, 'method')
      if (fn) {
        declarations.push(fn)
      }
      continue
    }
    if (child.type === 'property_declaration') {
      const property = propertyDeclaration(child, text, filePath, ownerFqn)
      if (property) {
        declarations.push(property)
      }
      continue
    }
    if (child.type === 'class_declaration' || child.type === 'object_declaration') {
      const nested = typeDeclaration(child, text, filePath, '', ownerFqn)
      if (nested) {
        declarations.push(nested)
      }
      continue
    }
    if (child.type === 'companion_object') {
      const companion = createDeclaration(child, 'object', 'Companion', null, text, filePath, {
        ownerFqn,
        fqn: `${ownerFqn}.Companion`,
        children: []
      })
      companion.children = bodyDeclarations(child, text, filePath, companion.fqn ?? ownerFqn)
      declarations.push(companion)
      continue
    }
    if (child.type === 'enum_entry') {
      const nameNode = child.namedChildren.find((item) => item.type === 'simple_identifier')
      const name = compactText(nameNode?.text ?? '')
      if (name) {
        declarations.push(
          createDeclaration(child, 'enumConstant', name, nameNode, text, filePath, { ownerFqn })
        )
      }
    }
  }
  return declarations
}
