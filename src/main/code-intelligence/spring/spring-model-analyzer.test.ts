import { describe, expect, it } from 'vitest'
import { WorkspaceSymbolIndex } from '../indexing/workspace-symbol-index'
import { parseJavaFileStub } from '../parsers/java-stub-parser'
import { TreeSitterRuntime } from '../parsers/tree-sitter-runtime'
import { buildSpringModel } from './spring-model-analyzer'

const FILES = {
  '/repo/src/main/java/com/example/order/OrderRepository.java': `package com.example.order;

public interface OrderRepository {
  Order save(Order order);
}
`,
  '/repo/src/main/java/com/example/order/OrderRepositoryImpl.java': `package com.example.order;

@Service
public class OrderRepositoryImpl implements OrderRepository {
  public Order save(Order order) { return order; }
}
`,
  '/repo/src/main/java/com/example/order/AlternateOrderRepository.java': `package com.example.order;

@Service
@Primary
public class AlternateOrderRepository implements OrderRepository {
  public Order save(Order order) { return order; }
}
`,
  '/repo/src/main/java/com/example/order/OrderService.java': `package com.example.order;

@Service
public class OrderService {
  @Autowired
  private OrderRepository repo;

  public Order create(Order order) {
    return repo.save(order);
  }
}
`,
  '/repo/src/main/java/com/example/order/OrderController.java': `package com.example.order;

@RestController
public class OrderController {
  private final OrderService service;

  public OrderController(OrderService service) {
    this.service = service;
  }
}
`,
  '/repo/src/main/java/com/example/order/AppConfig.java': `package com.example.order;

@Configuration
public class AppConfig {
  @Bean(name = {"clock", "systemClock"})
  public Clock clock() {
    return Clock.systemUTC();
  }
}
`
} as const

async function createFixture() {
  const runtime = new TreeSitterRuntime()
  const index = new WorkspaceSymbolIndex()
  const trees = new Map<string, Awaited<ReturnType<typeof runtime.parse>>>()
  for (const [filePath, source] of Object.entries(FILES)) {
    const tree = await runtime.parse('java', source)
    trees.set(filePath, tree)
    index.upsertFile(parseJavaFileStub(tree, source, { filePath, mtimeMs: 1, size: source.length }))
  }
  return { runtime, index, trees }
}

function positionOf(source: string, index: number) {
  const before = source.slice(0, index)
  const lines = before.split('\n')
  return { line: lines.length, column: (lines.at(-1)?.length ?? 0) + 1 }
}

describe('buildSpringModel', () => {
  it('discovers stereotype and @Bean beans with names and aliases', async () => {
    const { runtime, index } = await createFixture()
    try {
      const model = buildSpringModel(index)
      const names = model.beans.map((bean) => bean.name).sort()
      expect(names).toEqual([
        'alternateOrderRepository',
        'appConfig',
        'clock',
        'orderController',
        'orderRepositoryImpl',
        'orderService'
      ])
      const clock = model.beans.find((bean) => bean.name === 'clock')
      expect(clock).toMatchObject({
        kind: 'bean-method',
        aliases: ['systemClock'],
        typeText: 'Clock'
      })
    } finally {
      runtime.dispose()
    }
  })

  it('matches injection points by type, resolves primary, and exposes bean points', async () => {
    const { runtime, index } = await createFixture()
    try {
      const model = buildSpringModel(index)
      const service = model.beans.find((bean) => bean.name === 'orderService')!
      const serviceSource = FILES['/repo/src/main/java/com/example/order/OrderService.java']
      const targets = model.targetsAt(
        '/repo/src/main/java/com/example/order/OrderService.java',
        positionOf(serviceSource, serviceSource.indexOf('repo;'))
      )
      expect(targets.matches.map((match) => match.bean.name).sort()).toEqual([
        'alternateOrderRepository',
        'orderRepositoryImpl'
      ])
      expect(targets.matches[0]?.reason).toBe('primary')

      const controller = model.beans.find((bean) => bean.name === 'orderController')!
      const controllerSource = FILES['/repo/src/main/java/com/example/order/OrderController.java']
      const controllerTargets = model.targetsAt(
        '/repo/src/main/java/com/example/order/OrderController.java',
        positionOf(
          controllerSource,
          controllerSource.lastIndexOf('OrderService service') + 'OrderService '.length
        )
      )
      expect(controllerTargets.matches[0]?.bean.name).toBe('orderService')

      const points = model.listInjectionPoints(service.key)
      expect(points.injectionPoints.length).toBeGreaterThan(0)
      const controllerPoints = model.listInjectionPoints(controller.key)
      expect(controllerPoints.injectionPoints).toHaveLength(1)
      expect(controllerPoints.injectionPoints[0]?.kind).toBe('constructor-parameter')
    } finally {
      runtime.dispose()
    }
  })
})
