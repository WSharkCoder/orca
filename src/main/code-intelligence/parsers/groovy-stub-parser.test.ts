import { describe, expect, it } from 'vitest'
import { parseGroovyFileStub } from './groovy-stub-parser'
import { TreeSitterRuntime } from './tree-sitter-runtime'

const SOURCE = `package com.example.order

import java.time.Clock
import static java.util.Objects.requireNonNull

@Service('orderService')
class OrderService extends BaseService {
  @Autowired OrderRepository repo
  @Value('\\\${x}') String name

  @Override
  Order create(Order order) {
    repo.save(order)
  }

  @Bean
  Clock clock() {
    Clock.systemUTC()
  }

  def dynamic(value) {
    value.foo()
  }
}
`

async function parse() {
  const runtime = new TreeSitterRuntime()
  try {
    const tree = await runtime.parse('groovy', SOURCE)
    return parseGroovyFileStub(tree, SOURCE, {
      filePath: '/repo/src/main/groovy/com/example/order/OrderService.groovy',
      mtimeMs: 1,
      size: SOURCE.length
    })
  } finally {
    runtime.dispose()
  }
}

describe('parseGroovyFileStub', () => {
  it('extracts package, imports, class, annotations, fields, and methods', async () => {
    const stub = await parse()

    expect(stub.packageName).toBe('com.example.order')
    expect(stub.imports).toEqual([
      { text: 'java.time.Clock', static: false, wildcard: false },
      { text: 'java.util.Objects.requireNonNull', static: true, wildcard: false }
    ])

    const service = stub.declarations.find((item) => item.name === 'OrderService')
    expect(service).toMatchObject({
      kind: 'class',
      fqn: 'com.example.order.OrderService'
    })
    expect(service?.annotations.map((item) => item.name)).toEqual(['Service'])
    expect(service?.supertypes).toContain('BaseService')

    const repo = service?.children.find((item) => item.name === 'repo')
    expect(repo).toMatchObject({ kind: 'field', typeText: 'OrderRepository' })
    expect(repo?.annotations.map((item) => item.name)).toEqual(['Autowired'])

    const name = service?.children.find((item) => item.name === 'name')
    expect(name).toMatchObject({ kind: 'field', typeText: 'String' })

    const create = service?.children.find((item) => item.name === 'create')
    expect(create).toMatchObject({
      kind: 'method',
      typeText: 'Order',
      params: [{ name: 'order', typeText: 'Order' }]
    })
    expect(create?.annotations.map((item) => item.name)).toEqual(['Override'])

    const clock = service?.children.find((item) => item.name === 'clock')
    expect(clock).toMatchObject({ kind: 'method', typeText: 'Clock' })
    expect(clock?.annotations.map((item) => item.name)).toEqual(['Bean'])

    const dynamic = service?.children.find((item) => item.name === 'dynamic')
    expect(dynamic).toMatchObject({ kind: 'method', typeText: 'def' })
  })
})
