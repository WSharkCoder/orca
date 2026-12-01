import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { Parser, Language } from 'web-tree-sitter'

const require = createRequire(import.meta.url)

const JAVA_SOURCE = `package com.example.order;

import java.util.List;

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

const KOTLIN_SOURCE = `package com.example.order

import java.util.List

@Service
class OrderService(private val repo: OrderRepository) {
  val name: String = "order"

  fun create(order: Order): Order = repo.save(order)
}
`

const GROOVY_SOURCE = `package com.example.order

@Service
class OrderService {
  @Autowired OrderRepository repo

  Order create(Order order) {
    repo.save(order)
  }
}
`

function resolvePackageDir(packageName) {
  try {
    return dirname(require.resolve(`${packageName}/package.json`))
  } catch {
    return dirname(require.resolve(packageName))
  }
}

function collectNodeTypes(root) {
  const counts = new Map()
  const visit = (node) => {
    counts.set(node.type, (counts.get(node.type) ?? 0) + 1)
    for (const child of node.namedChildren) {
      visit(child)
    }
  }
  visit(root)
  return {
    counts,
    top: [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 16)
  }
}

async function verify(languageName, wasmPath, source, expectedTypes) {
  const language = await Language.load(wasmPath)
  const parser = new Parser()
  parser.setLanguage(language)
  const tree = parser.parse(source)
  const { counts, top } = collectNodeTypes(tree.rootNode)
  const missing = expectedTypes.filter((type) => !counts.has(type))
  console.log(
    `${languageName}: root=${tree.rootNode.type} hasError=${tree.rootNode.hasError} nodes=${top.map(([type, count]) => `${type}:${count}`).join(', ')}`
  )
  if (missing.length > 0) {
    throw new Error(`${languageName}: missing expected node types: ${missing.join(', ')}`)
  }
  parser.delete()
}

const webTreeSitterWasm = join(resolvePackageDir('web-tree-sitter'), 'web-tree-sitter.wasm')
await Parser.init({ locateFile: () => webTreeSitterWasm })

await verify('java', require.resolve('@lumis-sh/wasm-java/tree-sitter-java.wasm'), JAVA_SOURCE, [
  'class_declaration',
  'method_declaration',
  'field_declaration',
  'marker_annotation',
  'import_declaration'
])
await verify(
  'kotlin',
  require.resolve('@lumis-sh/wasm-kotlin/tree-sitter-kotlin.wasm'),
  KOTLIN_SOURCE,
  [
    'class_declaration',
    'function_declaration',
    'property_declaration',
    'annotation',
    'import_header'
  ]
)
await verify(
  'groovy',
  require.resolve('@lumis-sh/wasm-groovy/tree-sitter-groovy.wasm'),
  GROOVY_SOURCE,
  ['class_definition', 'function_definition', 'annotation']
)

console.log('tree-sitter grammar verification passed')
