import type { WorkspaceSymbolIndex } from '../indexing/workspace-symbol-index'
import { collectBeans } from './spring-bean-discovery'
import { collectInjectionPoints } from './spring-injection-points'
import { SpringModel } from './spring-model'

export { SpringModel } from './spring-model'

export function buildSpringModel(index: WorkspaceSymbolIndex): SpringModel {
  const beans = collectBeans(index)
  const points = collectInjectionPoints(index, beans)
  return new SpringModel(beans, points, index)
}
