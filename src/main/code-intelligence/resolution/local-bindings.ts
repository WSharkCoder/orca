import type { Node as TreeSitterNode } from 'web-tree-sitter'
import type { StubLanguage } from '../../../shared/code-intelligence/stubs/file-stub'
import type { TreeSitterText } from '../parsers/tree-sitter-text'
import { nodeCodeRange } from '../parsers/tree-sitter-text'

function nodeText(node: TreeSitterNode | null | undefined): string {
  return node?.text.trim() ?? ''
}
import type { LocalBinding } from './resolution-context'

function javaLocalBindings(parsedText: TreeSitterText, methodNode: TreeSitterNode): LocalBinding[] {
  const bindings: LocalBinding[] = []
  const addBinding = (typeNode: TreeSitterNode | null, nameNode: TreeSitterNode | null): void => {
    if (!typeNode || !nameNode) {
      return
    }
    bindings.push({
      name: nodeText(nameNode),
      typeText: nodeText(typeNode),
      range: nodeCodeRange(parsedText, nameNode)
    })
  }
  for (const parameter of methodNode.descendantsOfType(['formal_parameter', 'spread_parameter'])) {
    addBinding(
      parameter.childForFieldName('type') ?? parameter.namedChildren[0] ?? null,
      parameter.childForFieldName('name') ?? parameter.namedChildren.at(-1) ?? null
    )
  }
  for (const declaration of methodNode.descendantsOfType('local_variable_declaration')) {
    const type = declaration.childForFieldName('type') ?? declaration.namedChildren[0] ?? null
    for (const declarator of declaration.namedChildren.filter(
      (child) => child.type === 'variable_declarator'
    )) {
      addBinding(type, declarator.childForFieldName('name'))
    }
  }
  for (const loop of methodNode.descendantsOfType('enhanced_for_statement')) {
    addBinding(
      loop.childForFieldName('type') ?? loop.namedChildren[0] ?? null,
      loop.childForFieldName('name')
    )
  }
  for (const catchParameter of methodNode.descendantsOfType('catch_formal_parameter')) {
    addBinding(
      catchParameter.childForFieldName('type') ?? catchParameter.namedChildren[0] ?? null,
      catchParameter.childForFieldName('name') ?? catchParameter.namedChildren.at(-1) ?? null
    )
  }
  return bindings
}

function kotlinLocalBindings(
  parsedText: TreeSitterText,
  methodNode: TreeSitterNode
): LocalBinding[] {
  const bindings: LocalBinding[] = []
  const addBinding = (typeNode: TreeSitterNode | null, nameNode: TreeSitterNode | null): void => {
    if (!typeNode || !nameNode) {
      return
    }
    bindings.push({
      name: nodeText(nameNode),
      typeText: typeNode.text,
      range: nodeCodeRange(parsedText, nameNode)
    })
  }
  for (const parameter of methodNode.descendantsOfType('parameter')) {
    addBinding(
      parameter.namedChildren.find((child) => child.type === 'user_type') ?? null,
      parameter.namedChildren.find((child) => child.type === 'simple_identifier') ?? null
    )
  }
  for (const property of methodNode.descendantsOfType('property_declaration')) {
    const variable = property.namedChildren.find((child) => child.type === 'variable_declaration')
    addBinding(
      variable?.namedChildren.find((child) => child.type === 'user_type') ?? null,
      variable?.namedChildren.find((child) => child.type === 'simple_identifier') ?? null
    )
  }
  return bindings
}

function groovyLocalBindings(
  parsedText: TreeSitterText,
  methodNode: TreeSitterNode
): LocalBinding[] {
  const bindings: LocalBinding[] = []
  for (const parameter of methodNode.descendantsOfType('parameter')) {
    const nameNode = parameter.childForFieldName('name') ?? parameter.namedChildren.at(-1)
    if (!nameNode) {
      continue
    }
    bindings.push({
      name: nodeText(nameNode),
      typeText:
        nodeText(parameter.childForFieldName('type') ?? parameter.namedChildren.at(0)) || 'def',
      range: nodeCodeRange(parsedText, nameNode)
    })
  }
  return bindings
}

export function localBindings(
  language: StubLanguage,
  parsedText: TreeSitterText,
  methodNode: TreeSitterNode
): LocalBinding[] {
  if (language === 'kotlin') {
    return kotlinLocalBindings(parsedText, methodNode)
  }
  if (language === 'groovy') {
    return groovyLocalBindings(parsedText, methodNode)
  }
  return javaLocalBindings(parsedText, methodNode)
}
