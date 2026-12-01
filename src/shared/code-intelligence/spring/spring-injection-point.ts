import type { CodeRange } from '../symbols/code-location'

export type SpringInjectionKind =
  | 'field'
  | 'constructor-parameter'
  | 'method-parameter'
  | 'kotlin-constructor-property'
  | 'lombok-field'

export type SpringInjectionPoint = {
  key: string
  beanTypeText: string
  beanTypeFqn?: string
  name: string
  qualifier?: string
  kind: SpringInjectionKind
  filePath: string
  range: CodeRange
  nameRange: CodeRange
  ownerTypeFqn?: string
  ownerBeanKey?: string
}
