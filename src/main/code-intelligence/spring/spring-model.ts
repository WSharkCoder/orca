import type {
  SpringBean,
  SpringBeanMatch
} from '../../../shared/code-intelligence/spring/spring-bean'
import type {
  SpringBeansPage,
  SpringInjectionPointsPage,
  SpringInjectionTargets
} from '../../../shared/code-intelligence/spring/spring-model'
import type { SpringInjectionPoint } from '../../../shared/code-intelligence/spring/spring-injection-point'
import type { CodePosition } from '../../../shared/code-intelligence/protocol/code-intelligence-protocol'
import type { WorkspaceSymbolIndex } from '../indexing/workspace-symbol-index'
import { matchPoint } from './spring-bean-matcher'
import { rangeContainsPosition } from './spring-model-support'

export class SpringModel {
  private readonly beanByKey = new Map<string, SpringBean>()
  private readonly pointByKey = new Map<string, SpringInjectionPoint>()
  private readonly matchesByPointKey = new Map<string, SpringBeanMatch[]>()
  private readonly pointsByBeanKey = new Map<string, SpringInjectionPoint[]>()
  private readonly pointsByOwnerBeanKey = new Map<string, SpringInjectionPoint[]>()

  constructor(
    readonly beans: SpringBean[],
    readonly injectionPoints: SpringInjectionPoint[],
    private readonly index: WorkspaceSymbolIndex
  ) {
    for (const bean of beans) {
      this.beanByKey.set(bean.key, bean)
    }
    for (const point of injectionPoints) {
      this.pointByKey.set(point.key, point)
      if (point.ownerBeanKey) {
        const owned = this.pointsByOwnerBeanKey.get(point.ownerBeanKey)
        if (owned) {
          owned.push(point)
        } else {
          this.pointsByOwnerBeanKey.set(point.ownerBeanKey, [point])
        }
      }
      const matches = matchPoint(point, beans, this.index)
      this.matchesByPointKey.set(point.key, matches)
      for (const match of matches) {
        const existing = this.pointsByBeanKey.get(match.bean.key)
        if (existing) {
          existing.push(point)
        } else {
          this.pointsByBeanKey.set(match.bean.key, [point])
        }
      }
    }
    for (const bean of beans) {
      bean.injectionCount = this.pointsByBeanKey.get(bean.key)?.length ?? 0
    }
  }

  get beanCount(): number {
    return this.beans.length
  }

  listBeans(query = '', limit = 500): SpringBeansPage {
    const normalized = query.trim().toLowerCase()
    const filtered = normalized
      ? this.beans.filter(
          (bean) =>
            bean.name.toLowerCase().includes(normalized) ||
            bean.typeText.toLowerCase().includes(normalized) ||
            bean.annotations.some((annotation) => annotation.toLowerCase().includes(normalized))
        )
      : this.beans
    return {
      beans: filtered.slice(0, limit),
      total: filtered.length,
      truncated: filtered.length > limit
    }
  }

  listInjectionPoints(beanKey: string, limit = 500): SpringInjectionPointsPage {
    const points = this.pointsByOwnerBeanKey.get(beanKey) ?? []
    return {
      injectionPoints: points.slice(0, limit),
      total: points.length,
      truncated: points.length > limit
    }
  }

  listBeanReferences(beanKey: string, limit = 500): SpringInjectionPointsPage {
    const points = this.pointsByBeanKey.get(beanKey) ?? []
    return {
      injectionPoints: points.slice(0, limit),
      total: points.length,
      truncated: points.length > limit
    }
  }

  targetsAt(filePath: string, position: CodePosition): SpringInjectionTargets {
    for (const point of this.injectionPoints) {
      if (point.filePath === filePath && rangeContainsPosition(point.range, position)) {
        return { matches: this.matchesByPointKey.get(point.key) ?? [] }
      }
    }
    const bean = this.beans.find(
      (item) => item.filePath === filePath && rangeContainsPosition(item.nameRange, position)
    )
    return { matches: bean ? [{ bean, reason: 'type' }] : [] }
  }

  matchesForPoint(pointKey: string): SpringBeanMatch[] {
    return this.matchesByPointKey.get(pointKey) ?? []
  }

  pointAt(filePath: string, position: CodePosition): SpringInjectionPoint | undefined {
    return this.injectionPoints.find(
      (point) => point.filePath === filePath && rangeContainsPosition(point.range, position)
    )
  }

  beanByTypeFqn(typeFqn: string): SpringBean[] {
    return this.beans.filter((bean) => bean.typeFqn === typeFqn)
  }

  getBean(key: string): SpringBean | undefined {
    return this.beanByKey.get(key)
  }

  getPoint(key: string): SpringInjectionPoint | undefined {
    return this.pointByKey.get(key)
  }
}
