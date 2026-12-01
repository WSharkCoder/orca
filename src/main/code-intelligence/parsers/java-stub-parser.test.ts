import { describe, expect, it } from 'vitest'
import { parseJavaFileStub } from './java-stub-parser'
import { TreeSitterRuntime } from './tree-sitter-runtime'

const SOURCE = `package com.example.order;

import java.util.List;
import static java.util.Objects.requireNonNull;

@Service("orderService")
@Transactional
public class OrderService extends BaseService implements OrderApi {
  private final OrderRepository repo;

  public OrderService(OrderRepository repo) {
    this.repo = repo;
  }

  @Override
  public Order create(Order order) {
    return repo.save(order);
  }

  @Bean(name = {"clock", "systemClock"})
  public Clock clock() {
    return Clock.systemUTC();
  }

  public static class Nested {
    private int value;
  }
}

record OrderId(long id) {}

enum Status { NEW, PAID }

@interface Marker {}
`

async function parse() {
  const runtime = new TreeSitterRuntime()
  try {
    const tree = await runtime.parse('java', SOURCE)
    return parseJavaFileStub(tree, SOURCE, {
      filePath: '/repo/src/main/java/com/example/order/OrderService.java',
      mtimeMs: 1,
      size: SOURCE.length
    })
  } finally {
    runtime.dispose()
  }
}

describe('parseJavaFileStub', () => {
  it('extracts package, imports, types, annotations, and members', async () => {
    const stub = await parse()

    expect(stub.packageName).toBe('com.example.order')
    expect(stub.imports).toEqual([
      { text: 'java.util.List', static: false, wildcard: false },
      { text: 'java.util.Objects.requireNonNull', static: true, wildcard: false }
    ])
    expect(stub.parseStatus).toBe('ok')

    const orderService = stub.declarations.find((item) => item.name === 'OrderService')
    expect(orderService?.kind).toBe('class')
    expect(orderService?.fqn).toBe('com.example.order.OrderService')
    expect(orderService?.annotations.map((item) => item.name)).toEqual(['Service', 'Transactional'])
    expect(orderService?.supertypes).toEqual(['BaseService', 'OrderApi'])

    const field = orderService?.children.find((item) => item.name === 'repo')
    expect(field).toMatchObject({ kind: 'field', typeText: 'OrderRepository' })

    const constructor = orderService?.children.find((item) => item.kind === 'constructor')
    expect(constructor?.params).toMatchObject([{ name: 'repo', typeText: 'OrderRepository' }])

    const create = orderService?.children.find((item) => item.name === 'create')
    expect(create).toMatchObject({
      kind: 'method',
      typeText: 'Order',
      params: [{ name: 'order', typeText: 'Order' }]
    })
    expect(create?.annotations.map((item) => item.name)).toEqual(['Override'])

    const clock = orderService?.children.find((item) => item.name === 'clock')
    expect(clock?.annotations).toEqual([
      { name: 'Bean', argumentsText: 'name = {"clock", "systemClock"}' }
    ])

    const nested = orderService?.children.find((item) => item.name === 'Nested')
    expect(nested).toMatchObject({
      kind: 'class',
      fqn: 'com.example.order.OrderService.Nested'
    })

    const record = stub.declarations.find((item) => item.name === 'OrderId')
    expect(record).toMatchObject({ kind: 'record' })
    expect(record?.children.find((item) => item.name === 'id')).toMatchObject({
      kind: 'property',
      typeText: 'long'
    })

    const status = stub.declarations.find((item) => item.name === 'Status')
    expect(
      status?.children.filter((item) => item.kind === 'enumConstant').map((item) => item.name)
    ).toEqual(['NEW', 'PAID'])

    const marker = stub.declarations.find((item) => item.name === 'Marker')
    expect(marker?.kind).toBe('annotation')
  })
})
