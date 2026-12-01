import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { expect } from '@stablyai/playwright-test'
import { test as orcaTest } from '../desktop/electron-fixtures/orca-app'
import {
  activateGoldenWorktree,
  cleanupGoldenWorktree,
  createGoldenWorktree
} from '../golden-journeys/golden-source-control'
import { waitForSessionReady } from '../desktop/renderer-probes/store'

const REPOSITORY = `package com.example.order;

public interface OrderRepository {
  Order save(Order order);
}
`

const REPOSITORY_IMPL = `package com.example.order;

@Service
public class OrderRepositoryImpl implements OrderRepository {
  public Order save(Order order) {
    return order;
  }
}
`

const SERVICE = `package com.example.order;

@Service
public class OrderService {
  @Autowired
  private OrderRepository repo;

  public Order create(Order order) {
    return repo.save(order);
  }
}
`

const ORDER = `package com.example.order;

public record Order(long id, String name) {}
`

const KOTLIN_SERVICE = `package com.example.order

@Service
class KotlinOrderService(private val repo: OrderRepository) {
  fun create(order: Order): Order = repo.save(order)
}
`

const GROOVY_SERVICE = `package com.example.order

@Service
class GroovyOrderService {
  @Autowired OrderRepository repo

  Order create(Order order) {
    repo.save(order)
  }
}
`

function writeJavaFixture(root: string): void {
  const dir = path.join(root, 'source/main/java/com/example/order')
  mkdirSync(dir, { recursive: true })
  writeFileSync(path.join(dir, 'OrderRepository.java'), REPOSITORY)
  writeFileSync(path.join(dir, 'OrderRepositoryImpl.java'), REPOSITORY_IMPL)
  writeFileSync(path.join(dir, 'OrderService.java'), SERVICE)
  writeFileSync(path.join(dir, 'Order.java'), ORDER)
  writeFileSync(path.join(dir, 'KotlinOrderService.kt'), KOTLIN_SERVICE)
  writeFileSync(path.join(dir, 'GroovyOrderService.groovy'), GROOVY_SERVICE)
}

orcaTest(
  'resolves Java definitions and Spring beans through the host index',
  async ({ orcaPage, testRepoPath, registerPostElectronShutdownCleanup }) => {
    const fixture = createGoldenWorktree(testRepoPath, 'code-intelligence-java')
    registerPostElectronShutdownCleanup(async () => cleanupGoldenWorktree(testRepoPath, fixture))
    writeJavaFixture(fixture.worktreePath)

    await waitForSessionReady(orcaPage)
    await activateGoldenWorktree(orcaPage, testRepoPath, fixture.worktreePath)

    const workspace = await orcaPage.evaluate(() => {
      const state = window.__store!.getState()
      const worktreeId = state.activeWorktreeId!
      const worktree = state.getKnownWorktreeById(worktreeId)!
      return { worktreeId, rootPath: worktree.path }
    })

    await orcaPage.evaluate((args) => window.api.codeIntelligence.ensure(args), workspace)
    await expect
      .poll(
        () =>
          orcaPage.evaluate(async (args) => {
            const status = await window.api.codeIntelligence.getStatus({
              worktreeId: args.worktreeId
            })
            return status?.phase
          }, workspace),
        { timeout: 30_000 }
      )
      .toBe('ready')

    const servicePath = path.join(
      fixture.worktreePath,
      'source/main/java/com/example/order/OrderService.java'
    )
    const definition = await orcaPage.evaluate(async (args) => {
      const result = await window.api.codeIntelligence.definition({
        ...args,
        filePath: `${args.rootPath}/source/main/java/com/example/order/OrderService.java`,
        position: { line: 9, column: 17 }
      })
      return result
    }, workspace)
    expect(definition.type).toBe('definition')
    if (definition.type !== 'definition') {
      throw new Error('unexpected result')
    }
    expect(definition.result.status).toBe('resolved')
    expect(definition.result.targets[0]?.filePath).toContain('OrderRepository.java')

    const beans = await orcaPage.evaluate(async (args) => {
      const result = await window.api.codeIntelligence.springBeans({ ...args, limit: 20 })
      return result
    }, workspace)
    expect(beans.type).toBe('springBeans')
    if (beans.type !== 'springBeans') {
      throw new Error('unexpected result')
    }
    expect(beans.result.beans.map((bean) => bean.name).sort()).toEqual([
      'groovyOrderService',
      'kotlinOrderService',
      'orderRepositoryImpl',
      'orderService'
    ])

    const kotlinPosition = {
      line: 5,
      column: KOTLIN_SERVICE.split('\n')[4]!.indexOf('save') + 1
    }
    const kotlinDefinition = await orcaPage.evaluate(
      async (args) => {
        return window.api.codeIntelligence.definition({
          ...args,
          filePath: `${args.rootPath}/source/main/java/com/example/order/KotlinOrderService.kt`,
          position: args.position
        })
      },
      { ...workspace, position: kotlinPosition }
    )
    expect(kotlinDefinition.type).toBe('definition')
    if (kotlinDefinition.type !== 'definition') {
      throw new Error('unexpected result')
    }
    expect(kotlinDefinition.result.targets[0]?.filePath).toContain('OrderRepository.java')

    const groovyPosition = {
      line: 8,
      column: GROOVY_SERVICE.split('\n')[7]!.indexOf('save') + 1
    }
    const groovyDefinition = await orcaPage.evaluate(
      async (args) => {
        return window.api.codeIntelligence.definition({
          ...args,
          filePath: `${args.rootPath}/source/main/java/com/example/order/GroovyOrderService.groovy`,
          position: args.position
        })
      },
      { ...workspace, position: groovyPosition }
    )
    expect(groovyDefinition.type).toBe('definition')
    if (groovyDefinition.type !== 'definition') {
      throw new Error('unexpected result')
    }
    expect(groovyDefinition.result.targets[0]?.filePath).toContain('OrderRepository.java')

    await orcaPage.evaluate(() => {
      const state = window.__store!.getState()
      state.setRightSidebarOpen(true)
      state.setRightSidebarTab('spring')
    })
    await expect(orcaPage.getByText('orderService', { exact: true }).first()).toBeVisible({
      timeout: 30_000
    })

    const fileId = await orcaPage.evaluate(
      (args) => {
        const state = window.__store!.getState()
        const fileId = state.openFile(
          {
            filePath: args.filePath,
            relativePath: 'source/main/java/com/example/order/OrderService.java',
            worktreeId: args.worktreeId,
            language: 'java',
            mode: 'edit'
          },
          { focusEditor: true }
        )
        state.setPendingEditorReveal({
          filePath: args.filePath,
          fileId,
          line: 9,
          column: 16,
          matchLength: 4
        })
        return fileId
      },
      { ...workspace, filePath: servicePath }
    )
    expect(fileId).toBeTruthy()

    await expect(orcaPage.locator('.monaco-editor').first()).toBeVisible({ timeout: 30_000 })
    await orcaPage.keyboard.press('F12')
    await expect(
      orcaPage.locator('.editor-header-path').filter({ hasText: 'OrderRepository.java' })
    ).toBeVisible({ timeout: 30_000 })
  }
)
