import type {
  SpringBean,
  SpringBeanMatch,
  SpringBeanMatchReason
} from '../../../shared/code-intelligence/spring/spring-bean'
import type { SpringInjectionPoint } from '../../../shared/code-intelligence/spring/spring-injection-point'
import type { WorkspaceSymbolIndex } from '../indexing/workspace-symbol-index'
import { simpleTypeName } from './spring-model-support'

const PRIMARY_ANNOTATION = 'Primary'

export function matchPoint(
  point: SpringInjectionPoint,
  beans: SpringBean[],
  index: WorkspaceSymbolIndex
): SpringBeanMatch[] {
  const matches = new Map<string, SpringBeanMatchReason>()
  const qualifier = point.qualifier
  for (const bean of beans) {
    const names = [bean.name, ...bean.aliases]
    if (qualifier && names.includes(qualifier)) {
      matches.set(bean.key, 'qualifier')
      continue
    }
    if (names.includes(point.name)) {
      matches.set(bean.key, 'name')
      continue
    }
    if (point.beanTypeFqn && bean.typeFqn) {
      if (index.typeHierarchyFqns(bean.typeFqn).has(point.beanTypeFqn)) {
        matches.set(bean.key, bean.annotations.includes(PRIMARY_ANNOTATION) ? 'primary' : 'type')
        continue
      }
    }
    if (
      !point.beanTypeFqn &&
      simpleTypeName(bean.typeText) === simpleTypeName(point.beanTypeText)
    ) {
      matches.set(bean.key, bean.annotations.includes(PRIMARY_ANNOTATION) ? 'primary' : 'type')
    }
  }
  return [...matches.entries()]
    .map(([key, reason]) => {
      const bean = beans.find((item) => item.key === key)!
      return { bean, reason }
    })
    .sort((a, b) => (a.reason === 'primary' ? -1 : b.reason === 'primary' ? 1 : 0))
}
