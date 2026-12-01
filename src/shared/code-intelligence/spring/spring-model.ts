import type { SpringBean, SpringBeanMatch } from './spring-bean'
import type { SpringInjectionPoint } from './spring-injection-point'

export type SpringBeansPage = {
  beans: SpringBean[]
  total: number
  truncated: boolean
}

export type SpringInjectionPointsPage = {
  injectionPoints: SpringInjectionPoint[]
  total: number
  truncated: boolean
}

export type SpringInjectionTargets = {
  matches: SpringBeanMatch[]
}

export type SpringModelSnapshot = {
  beans: SpringBean[]
  injectionPoints: SpringInjectionPoint[]
}
