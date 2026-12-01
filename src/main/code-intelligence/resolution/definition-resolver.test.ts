import { describe, expect, it } from 'vitest'
import { WorkspaceSymbolIndex } from '../indexing/workspace-symbol-index'
import { parseJavaFileStub } from '../parsers/java-stub-parser'
import { TreeSitterRuntime } from '../parsers/tree-sitter-runtime'
import { resolveDefinition } from './definition-resolver'

const REPOSITORY = `package com.example.order;

public interface OrderRepository {
  Order save(Order order);
}
`

const ORDER = `package com.example.order;

public record Order(long id, String name) {}
`

const SERVICE = `package com.example.order;

@Service
public class OrderService {
  private final OrderRepository repo;

  public OrderService(OrderRepository repo) {
    this.repo = repo;
  }

  public Order create(Order order) {
    return repo.save(order);
  }
}
`

function positionOf(source: string, index: number) {
  const before = source.slice(0, index)
  const lines = before.split('\n')
  return { line: lines.length, column: (lines.at(-1)?.length ?? 0) + 1 }
}

async function createFixture() {
  const runtime = new TreeSitterRuntime()
  const index = new WorkspaceSymbolIndex()
  const files = [
    ['/repo/src/main/java/com/example/order/OrderRepository.java', REPOSITORY],
    ['/repo/src/main/java/com/example/order/Order.java', ORDER],
    ['/repo/src/main/java/com/example/order/OrderService.java', SERVICE]
  ] as const
  const trees = new Map<string, Awaited<ReturnType<typeof runtime.parse>>>()
  for (const [filePath, source] of files) {
    const tree = await runtime.parse('java', source)
    trees.set(filePath, tree)
    index.upsertFile(parseJavaFileStub(tree, source, { filePath, mtimeMs: 1, size: source.length }))
  }
  return { runtime, index, trees }
}

describe('resolveDefinition (Java)', () => {
  it('resolves method calls through field types', async () => {
    const { runtime, index, trees } = await createFixture()
    try {
      const tree = trees.get('/repo/src/main/java/com/example/order/OrderService.java')!
      const result = resolveDefinition(
        index,
        'java',
        '/repo/src/main/java/com/example/order/OrderService.java',
        SERVICE,
        tree,
        positionOf(SERVICE, SERVICE.indexOf('save'))
      )
      expect(result.status).toBe('resolved')
      expect(result.targets[0]?.filePath).toBe(
        '/repo/src/main/java/com/example/order/OrderRepository.java'
      )
      expect(result.targets[0]?.range.startLine).toBe(4)
      expect(result.targets[0]?.range.startColumn).toBe(9)
    } finally {
      runtime.dispose()
    }
  })

  it('resolves fields, parameters, and type references', async () => {
    const { runtime, index, trees } = await createFixture()
    try {
      const tree = trees.get('/repo/src/main/java/com/example/order/OrderService.java')!
      const filePath = '/repo/src/main/java/com/example/order/OrderService.java'

      const fieldResult = resolveDefinition(
        index,
        'java',
        filePath,
        SERVICE,
        tree,
        positionOf(SERVICE, SERVICE.indexOf('repo;'))
      )
      expect(fieldResult.targets[0]?.kind).toBe('field')

      const assignment = SERVICE.indexOf('repo = repo')
      const parameterResult = resolveDefinition(
        index,
        'java',
        filePath,
        SERVICE,
        tree,
        positionOf(SERVICE, assignment + 'repo = '.length)
      )
      expect(parameterResult.targets[0]?.range.startLine).toBe(7)

      const typeResult = resolveDefinition(
        index,
        'java',
        filePath,
        SERVICE,
        tree,
        positionOf(SERVICE, SERVICE.indexOf('OrderRepository repo'))
      )
      expect(typeResult.targets[0]?.filePath).toBe(
        '/repo/src/main/java/com/example/order/OrderRepository.java'
      )
    } finally {
      runtime.dispose()
    }
  })
})
