import type { CodeRange } from '../symbols/code-location'

export type SpringBeanKind =
  | 'component'
  | 'service'
  | 'repository'
  | 'controller'
  | 'configuration'
  | 'bean-method'
  | 'spring-data'
  | 'mapper'
  | 'feign-client'
  | 'other'

export type SpringBean = {
  key: string
  name: string
  aliases: string[]
  typeText: string
  typeFqn?: string
  kind: SpringBeanKind
  filePath: string
  range: CodeRange
  nameRange: CodeRange
  annotations: string[]
  moduleRoot?: string
  profiles: string[]
  injectionCount: number
}

export type SpringBeanMatchReason = 'qualifier' | 'name' | 'type' | 'primary'

export type SpringBeanMatch = {
  bean: SpringBean
  reason: SpringBeanMatchReason
}
