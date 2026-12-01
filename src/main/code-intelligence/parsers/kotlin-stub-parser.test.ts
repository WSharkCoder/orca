import { describe, expect, it } from 'vitest'
import { parseKotlinFileStub } from './kotlin-stub-parser'
import { TreeSitterRuntime } from './tree-sitter-runtime'

const SOURCE = `package com.example.order

import java.time.Clock
import java.util.*
import com.example.mapper.OrderMapper as Mapper

interface OrderApi<T> {
  fun create(order: T): T
}

enum class Status { NEW, PAID }

@Service
class OrderService @Autowired constructor(
  private val repo: OrderRepository,
  @Qualifier("primary") val mapper: Mapper
) : BaseService(), OrderApi<Order> {
  @Value("\\\${x}")
  val name: String = "order"

  companion object {
    const val NAME = "order"
  }

  @Bean
  fun clock(): Clock = Clock.systemUTC()

  override fun create(order: Order): Order = repo.save(order)
}

@Configuration(proxyBeanMethods = false)
object AppConfig {
  @Bean
  fun clock(): Clock = Clock.systemUTC()
}

typealias OrderId = Long
`

async function parse() {
  const runtime = new TreeSitterRuntime()
  try {
    const tree = await runtime.parse('kotlin', SOURCE)
    return parseKotlinFileStub(tree, SOURCE, {
      filePath: '/repo/src/main/kotlin/com/example/order/OrderService.kt',
      mtimeMs: 1,
      size: SOURCE.length
    })
  } finally {
    runtime.dispose()
  }
}

describe('parseKotlinFileStub', () => {
  it('extracts package, imports, types, annotations, and members', async () => {
    const stub = await parse()

    expect(stub.packageName).toBe('com.example.order')
    expect(stub.imports).toEqual([
      { text: 'java.time.Clock', static: false, wildcard: false, alias: undefined },
      { text: 'java.util.*', static: false, wildcard: true, alias: undefined },
      { text: 'com.example.mapper.OrderMapper', static: false, wildcard: false, alias: 'Mapper' }
    ])
    expect(stub.parseStatus).toBe('ok')

    const orderApi = stub.declarations.find((item) => item.name === 'OrderApi')
    expect(orderApi?.kind).toBe('interface')
    expect(orderApi?.children.find((item) => item.name === 'create')).toMatchObject({
      kind: 'method',
      typeText: 'T',
      params: [{ name: 'order', typeText: 'T' }]
    })

    const status = stub.declarations.find((item) => item.name === 'Status')
    expect(status?.kind).toBe('enum')
    expect(
      status?.children.filter((item) => item.kind === 'enumConstant').map((item) => item.name)
    ).toEqual(['NEW', 'PAID'])

    const service = stub.declarations.find((item) => item.name === 'OrderService')
    expect(service?.kind).toBe('class')
    expect(service?.annotations.map((item) => item.name)).toEqual(['Service'])
    expect(service?.params).toMatchObject([
      { name: 'repo', typeText: 'OrderRepository' },
      { name: 'mapper', typeText: 'Mapper' }
    ])
    expect(service?.supertypes).toEqual(['BaseService', 'OrderApi<Order>'])

    const properties = service?.children.filter((item) => item.kind === 'property')
    expect(properties?.map((item) => item.name)).toEqual(['repo', 'mapper', 'name'])
    expect(properties?.find((item) => item.name === 'mapper')?.annotations).toEqual([
      { name: 'Qualifier', argumentsText: '"primary"' }
    ])

    const companion = service?.children.find((item) => item.kind === 'object')
    expect(companion).toMatchObject({ name: 'Companion' })

    const clock = service?.children.find((item) => item.name === 'clock')
    expect(clock).toMatchObject({ kind: 'method', typeText: 'Clock' })
    expect(clock?.annotations.map((item) => item.name)).toEqual(['Bean'])

    const create = service?.children.find((item) => item.name === 'create')
    expect(create).toMatchObject({
      kind: 'method',
      typeText: 'Order',
      params: [{ name: 'order', typeText: 'Order' }]
    })

    const config = stub.declarations.find((item) => item.name === 'AppConfig')
    expect(config).toMatchObject({ kind: 'object' })
    expect(config?.annotations.map((item) => item.name)).toEqual(['Configuration'])

    const alias = stub.declarations.find((item) => item.name === 'OrderId')
    expect(alias).toMatchObject({ kind: 'typealias', typeText: 'Long' })
  })
})
