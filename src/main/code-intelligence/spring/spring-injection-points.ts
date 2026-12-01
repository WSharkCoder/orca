import type { SpringInjectionPoint } from '../../../shared/code-intelligence/spring/spring-injection-point'
import type {
  StubAnnotation,
  StubDeclaration
} from '../../../shared/code-intelligence/stubs/file-stub'
import type { CodeRange } from '../../../shared/code-intelligence/symbols/code-location'
import type { IndexedDeclaration, WorkspaceSymbolIndex } from '../indexing/workspace-symbol-index'
import type { SpringBean } from '../../../shared/code-intelligence/spring/spring-bean'
import {
  annotationValues,
  findAnnotation,
  hasAnnotation,
  simpleAnnotationName,
  typeFqnOf
} from './spring-model-support'

const INJECTION_ANNOTATIONS = new Set(['Autowired', 'Resource', 'Inject'])
const LOMBOK_REQUIRED_ARGS = 'RequiredArgsConstructor'

function injectionQualifier(annotations: readonly StubAnnotation[]): string | undefined {
  const qualifier = findAnnotation(annotations, 'Qualifier')
  const qualifierValues = annotationValues(qualifier)
  if (qualifierValues.length > 0) {
    return qualifierValues[0]
  }
  const resource = findAnnotation(annotations, 'Resource')
  const resourceValues = annotationValues(resource)
  return resourceValues[0]
}

export function collectInjectionPoints(
  index: WorkspaceSymbolIndex,
  beans: SpringBean[]
): SpringInjectionPoint[] {
  const beanByType = new Map<string, SpringBean>()
  for (const bean of beans) {
    if (bean.typeFqn) {
      const existing = beanByType.get(bean.typeFqn)
      if (!existing || bean.kind !== 'bean-method') {
        beanByType.set(bean.typeFqn, bean)
      }
    }
  }
  const points: SpringInjectionPoint[] = []
  const pushPoint = (
    item: IndexedDeclaration,
    declaration: StubDeclaration,
    kind: SpringInjectionPoint['kind'],
    typeText: string,
    name: string,
    range: CodeRange,
    nameRange: CodeRange,
    annotations: readonly StubAnnotation[],
    ownerBean: SpringBean | undefined
  ): void => {
    const beanTypeFqn = typeFqnOf(index, declaration, item.fileStub, typeText)
    points.push({
      key: `${item.fileStub.filePath}:${nameRange.startLine}:${nameRange.startColumn}:${name}`,
      beanTypeText: typeText,
      beanTypeFqn,
      name,
      qualifier: injectionQualifier(annotations),
      kind,
      filePath: item.fileStub.filePath,
      range,
      nameRange,
      ownerTypeFqn: declaration.ownerFqn ?? declaration.fqn,
      ownerBeanKey: ownerBean?.key
    })
  }

  for (const item of index.typeDeclarations()) {
    const declaration = item.declaration
    const ownerBean = declaration.fqn ? beanByType.get(declaration.fqn) : undefined
    if (!ownerBean) {
      continue
    }
    const constructorMethods = declaration.children.filter((child) => child.kind === 'constructor')
    const requiredArgsConstructor =
      hasAnnotation(declaration.annotations, LOMBOK_REQUIRED_ARGS) ||
      hasAnnotation(declaration.annotations, 'AllArgsConstructor')

    for (const field of declaration.children) {
      if (field.kind !== 'field' && field.kind !== 'property') {
        continue
      }
      const annotated = field.annotations.some((annotation) =>
        INJECTION_ANNOTATIONS.has(simpleAnnotationName(annotation.name))
      )
      const lombokField =
        requiredArgsConstructor &&
        field.kind === 'field' &&
        field.modifiers.includes('final') &&
        field.initialized === false
      const recordComponent = declaration.kind === 'record' && field.kind === 'property'
      if (!annotated && !lombokField && !recordComponent) {
        continue
      }
      pushPoint(
        item,
        declaration,
        recordComponent
          ? 'constructor-parameter'
          : lombokField
            ? 'lombok-field'
            : field.kind === 'property'
              ? 'kotlin-constructor-property'
              : 'field',
        field.typeText ?? 'Object',
        field.name,
        field.range,
        field.nameRange,
        field.annotations,
        ownerBean
      )
    }

    if (declaration.params && declaration.params.length > 0) {
      for (const parameter of declaration.params) {
        if (!parameter.typeText) {
          continue
        }
        const parameterAnnotations = parameter.annotations ?? []
        pushPoint(
          item,
          declaration,
          declaration.kind === 'record' ? 'constructor-parameter' : 'kotlin-constructor-property',
          parameter.typeText,
          parameter.name,
          parameter.range ?? declaration.range,
          parameter.nameRange ?? declaration.range,
          parameterAnnotations,
          ownerBean
        )
      }
    }

    for (const constructor of constructorMethods) {
      const implicitInjection = constructorMethods.length === 1
      const annotatedInjection = hasAnnotation(constructor.annotations, 'Autowired')
      if (!implicitInjection && !annotatedInjection) {
        continue
      }
      for (const parameter of constructor.params ?? []) {
        pushPoint(
          item,
          declaration,
          'constructor-parameter',
          parameter.typeText,
          parameter.name,
          parameter.range ?? constructor.range,
          parameter.nameRange ?? constructor.range,
          parameter.annotations ?? [],
          ownerBean
        )
      }
    }

    for (const method of declaration.children) {
      if (
        (method.kind !== 'method' && method.kind !== 'function') ||
        !hasAnnotation(method.annotations, 'Autowired')
      ) {
        continue
      }
      for (const parameter of method.params ?? []) {
        pushPoint(
          item,
          declaration,
          'method-parameter',
          parameter.typeText,
          parameter.name,
          parameter.range ?? method.range,
          parameter.nameRange ?? method.range,
          parameter.annotations ?? [],
          ownerBean
        )
      }
    }
  }
  return points
}
