import { describe, expect, it } from 'vitest'
import { WorkspaceSymbolIndex } from '../indexing/workspace-symbol-index'
import { parseJavaFileStub } from '../parsers/java-stub-parser'
import { TreeSitterRuntime } from '../parsers/tree-sitter-runtime'
import { findReferences } from './reference-resolver'

const REPOSITORY = `package com.example.order;

public interface OrderRepository {
  Order save(Order order);
}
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

const SOURCES = new Map([
  ['/repo/src/main/java/com/example/order/OrderRepository.java', REPOSITORY],
  ['/repo/src/main/java/com/example/order/OrderService.java', SERVICE]
])

function positionOf(source: string, index: number) {
  const before = source.slice(0, index)
  const lines = before.split('\n')
  return { line: lines.length, column: (lines.at(-1)?.length ?? 0) + 1 }
}

async function createFixture() {
  const runtime = new TreeSitterRuntime()
  const index = new WorkspaceSymbolIndex()
  const trees = new Map<string, Awaited<ReturnType<typeof runtime.parse>>>()
  for (const [filePath, source] of SOURCES) {
    const tree = await runtime.parse('java', source)
    trees.set(filePath, tree)
    index.upsertFile(parseJavaFileStub(tree, source, { filePath, mtimeMs: 1, size: source.length }))
  }
  return { runtime, index, trees }
}

describe('findReferences (Java)', () => {
  it('finds method call sites across files', async () => {
    const { runtime, index, trees } = await createFixture()
    try {
      const result = await findReferences(
        { index, runtime, readSource: (filePath) => SOURCES.get(filePath) },
        'java',
        '/repo/src/main/java/com/example/order/OrderRepository.java',
        REPOSITORY,
        trees.get('/repo/src/main/java/com/example/order/OrderRepository.java')!,
        positionOf(REPOSITORY, REPOSITORY.indexOf('save')),
        true
      )
      expect(result.truncated).toBe(false)
      expect(
        result.locations.map((location) => [
          location.filePath.split('/').at(-1),
          location.range.startLine
        ])
      ).toEqual([
        ['OrderRepository.java', 4],
        ['OrderService.java', 12]
      ])
    } finally {
      runtime.dispose()
    }
  })

  it('finds field usages in the current file', async () => {
    const { runtime, index, trees } = await createFixture()
    try {
      const result = await findReferences(
        { index, runtime, readSource: (filePath) => SOURCES.get(filePath) },
        'java',
        '/repo/src/main/java/com/example/order/OrderService.java',
        SERVICE,
        trees.get('/repo/src/main/java/com/example/order/OrderService.java')!,
        positionOf(SERVICE, SERVICE.indexOf('repo;')),
        false
      )
      expect(
        result.locations.map((location) => location.range.startLine).sort((a, b) => a - b)
      ).toEqual([8, 12])
    } finally {
      runtime.dispose()
    }
  })
})
