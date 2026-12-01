import type {
  SpringBean,
  SpringBeanKind
} from '../../../shared/code-intelligence/spring/spring-bean'
import type {
  StubAnnotation,
  StubDeclaration
} from '../../../shared/code-intelligence/stubs/file-stub'
import type { WorkspaceSymbolIndex } from '../indexing/workspace-symbol-index'
import {
  annotationValues,
  decapitalizeBeanName,
  findAnnotation,
  hasAnnotation,
  simpleAnnotationName,
  simpleTypeName,
  typeFqnOf
} from './spring-model-support'

const STEREOTYPE_KINDS: Record<string, SpringBeanKind> = {
  Component: 'component',
  Service: 'service',
  Repository: 'repository',
  Controller: 'controller',
  RestController: 'controller',
  Configuration: 'configuration',
  ControllerAdvice: 'other',
  RestControllerAdvice: 'other',
  SpringBootApplication: 'configuration',
  Mapper: 'mapper',
  FeignClient: 'feign-client'
}

function beanKindForAnnotations(
  annotations: readonly StubAnnotation[],
  annotationMeta: Map<string, StubAnnotation[]>,
  depth = 0
): SpringBeanKind | null {
  for (const annotation of annotations) {
    const name = simpleAnnotationName(annotation.name)
    const direct = STEREOTYPE_KINDS[name]
    if (direct) {
      return direct
    }
  }
  if (depth >= 3) {
    return null
  }
  for (const annotation of annotations) {
    const meta = annotationMeta.get(simpleAnnotationName(annotation.name))
    if (meta && meta.length > 0) {
      const nested = beanKindForAnnotations(meta, annotationMeta, depth + 1)
      if (nested) {
        return nested
      }
    }
  }
  return null
}

function isSpringDataRepository(declaration: StubDeclaration): boolean {
  if (declaration.kind !== 'interface' && declaration.kind !== 'class') {
    return false
  }
  return (declaration.supertypes ?? []).some((supertype) =>
    simpleTypeName(supertype).endsWith('Repository')
  )
}

function beanProfiles(annotations: readonly StubAnnotation[]): string[] {
  const profile = findAnnotation(annotations, 'Profile')
  return profile ? annotationValues(profile) : []
}

function beanNameAndAliases(
  declaration: StubDeclaration,
  annotation: StubAnnotation | undefined
): { name: string; aliases: string[] } {
  const values = annotationValues(annotation)
  if (values.length > 0) {
    return { name: values[0]!, aliases: values.slice(1) }
  }
  return { name: decapitalizeBeanName(declaration.name), aliases: [] }
}

function metadataAnnotationMap(index: WorkspaceSymbolIndex): Map<string, StubAnnotation[]> {
  const map = new Map<string, StubAnnotation[]>()
  for (const item of index.typeDeclarations()) {
    if (item.declaration.kind !== 'annotation') {
      continue
    }
    map.set(item.declaration.name, item.declaration.annotations)
    if (item.declaration.fqn) {
      map.set(item.declaration.fqn, item.declaration.annotations)
    }
  }
  return map
}

export function collectBeans(index: WorkspaceSymbolIndex): SpringBean[] {
  const annotationMeta = metadataAnnotationMap(index)
  const beans: SpringBean[] = []
  for (const item of index.typeDeclarations()) {
    if (item.fileStub.origin === 'dependency') {
      continue
    }
    const declaration = item.declaration
    const annotations = declaration.annotations
    const directKind = beanKindForAnnotations(annotations, annotationMeta) ?? null
    const springData = directKind === null && isSpringDataRepository(declaration)
    if (!directKind && !springData) {
      continue
    }
    const stereotype = annotations.find(
      (annotation) => simpleAnnotationName(annotation.name) in STEREOTYPE_KINDS
    )
    const { name, aliases } = beanNameAndAliases(declaration, stereotype)
    beans.push({
      key: `${item.fileStub.filePath}:${declaration.range.startLine}:${declaration.range.startColumn}:${name}`,
      name,
      aliases,
      typeText: declaration.name,
      typeFqn: declaration.fqn,
      kind: springData ? 'spring-data' : (directKind ?? 'other'),
      filePath: item.fileStub.filePath,
      range: declaration.range,
      nameRange: declaration.nameRange,
      annotations: annotations.map((annotation) => simpleAnnotationName(annotation.name)),
      profiles: beanProfiles(annotations),
      injectionCount: 0
    })
    if (directKind === 'configuration') {
      const beanMethods = declaration.children.filter(
        (child) =>
          (child.kind === 'method' || child.kind === 'function') &&
          hasAnnotation(child.annotations, 'Bean')
      )
      for (const method of beanMethods) {
        const beanAnnotation = findAnnotation(method.annotations, 'Bean')
        const methodName = method.name
        const values = annotationValues(beanAnnotation)
        const beanName = values[0] ?? methodName
        beans.push({
          key: `${item.fileStub.filePath}:${method.range.startLine}:${method.range.startColumn}:${beanName}`,
          name: beanName,
          aliases: values.slice(1),
          typeText: method.typeText ?? 'Object',
          typeFqn: typeFqnOf(index, declaration, item.fileStub, method.typeText),
          kind: 'bean-method',
          filePath: item.fileStub.filePath,
          range: method.range,
          nameRange: method.nameRange,
          annotations: method.annotations.map((annotation) =>
            simpleAnnotationName(annotation.name)
          ),
          profiles: beanProfiles(method.annotations),
          injectionCount: 0
        })
      }
    }
  }
  return beans
}
