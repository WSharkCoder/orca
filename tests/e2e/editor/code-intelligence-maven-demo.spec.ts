import { cpSync } from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'
import { expect } from '@stablyai/playwright-test'
import { test } from '../desktop/electron-fixtures/orca-app'
import {
  activateGoldenWorktree,
  cleanupGoldenWorktree,
  createGoldenWorktree
} from '../golden-journeys/golden-source-control'
import { waitForSessionReady } from '../desktop/renderer-probes/store'

const FIXTURE_DIR = path.join(process.cwd(), 'tests/e2e/fixtures/spring-boot-maven-demo')
const DEMO_MAIN = path.join('src', 'main', 'java', 'com', 'example', 'demo')

function installMavenDemo(worktreePath: string): void {
  cpSync(path.join(FIXTURE_DIR, 'src'), path.join(worktreePath, 'src'), { recursive: true })
  cpSync(path.join(FIXTURE_DIR, 'pom.xml'), path.join(worktreePath, 'pom.xml'))
}

async function focusEditor(orcaPage: Page): Promise<void> {
  await orcaPage.evaluate(() => {
    const editContext = document.querySelector<HTMLElement>('.monaco-editor .native-edit-context')
    editContext?.focus()
  })
}

function positionOf(source: string, index: number) {
  const before = source.slice(0, index)
  const lines = before.split('\n')
  return { line: lines.length, column: (lines.at(-1)?.length ?? 0) + 1 }
}

test('Maven Spring Boot demo exposes navigation, symbols, usages, and Spring beans', async ({
  orcaPage,
  testRepoPath,
  registerPostElectronShutdownCleanup
}) => {
  const fixture = createGoldenWorktree(testRepoPath, 'code-intelligence-maven-demo')
  registerPostElectronShutdownCleanup(async () => cleanupGoldenWorktree(testRepoPath, fixture))
  installMavenDemo(fixture.worktreePath)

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

  const orderServicePath = path.join(fixture.worktreePath, DEMO_MAIN, 'OrderService.java')
  const repositoryPath = path.join(fixture.worktreePath, DEMO_MAIN, 'OrderRepository.java')
  const serviceSource = await orcaPage.evaluate(
    (filePath) => window.api.fs.readFile({ filePath }),
    orderServicePath
  )
  const repositorySource = await orcaPage.evaluate(
    (filePath) => window.api.fs.readFile({ filePath }),
    repositoryPath
  )

  const documentSymbols = await orcaPage.evaluate(
    async (args) => {
      return window.api.codeIntelligence.documentSymbols({
        ...args,
        filePath: args.filePath
      })
    },
    { ...workspace, filePath: orderServicePath }
  )
  expect(documentSymbols.type).toBe('documentSymbols')
  if (documentSymbols.type !== 'documentSymbols') {
    throw new Error('unexpected result')
  }
  expect(documentSymbols.result.symbols[0]?.name).toBe('OrderService')
  expect(documentSymbols.result.symbols[0]?.children?.map((symbol) => symbol.name)).toEqual([
    'orderRepository',
    'OrderService',
    'createOrder'
  ])

  const savePosition = positionOf(serviceSource.content, serviceSource.content.indexOf('save'))
  const definition = await orcaPage.evaluate(
    async (args) => {
      return window.api.codeIntelligence.definition({
        ...args,
        filePath: args.filePath,
        position: args.position
      })
    },
    { ...workspace, filePath: orderServicePath, position: savePosition }
  )
  expect(definition.type).toBe('definition')
  if (definition.type !== 'definition') {
    throw new Error('unexpected result')
  }
  expect(definition.result.status).toBe('resolved')
  expect(definition.result.targets[0]?.filePath).toBe(repositoryPath)

  const saveDeclarationPosition = positionOf(
    repositorySource.content,
    repositorySource.content.indexOf('save')
  )
  const references = await orcaPage.evaluate(
    async (args) => {
      return window.api.codeIntelligence.references({
        ...args,
        filePath: args.filePath,
        position: args.position,
        includeDeclaration: true
      })
    },
    { ...workspace, filePath: repositoryPath, position: saveDeclarationPosition }
  )
  expect(references.type).toBe('references')
  if (references.type !== 'references') {
    throw new Error('unexpected result')
  }
  expect(references.result.locations.map((location) => path.basename(location.filePath))).toEqual(
    expect.arrayContaining(['OrderRepository.java', 'OrderService.java'])
  )

  const workspaceSymbols = await orcaPage.evaluate(async (args) => {
    return window.api.codeIntelligence.workspaceSymbols({ ...args, query: 'OrderService' })
  }, workspace)
  expect(workspaceSymbols.type).toBe('workspaceSymbols')
  if (workspaceSymbols.type !== 'workspaceSymbols') {
    throw new Error('unexpected result')
  }
  expect(workspaceSymbols.result.map((symbol) => symbol.name)).toEqual(
    expect.arrayContaining(['OrderService', 'KotlinOrderService', 'GroovyOrderService'])
  )

  const beans = await orcaPage.evaluate(async (args) => {
    return window.api.codeIntelligence.springBeans({ ...args, limit: 50 })
  }, workspace)
  expect(beans.type).toBe('springBeans')
  if (beans.type !== 'springBeans') {
    throw new Error('unexpected result')
  }
  expect(beans.result.beans.map((bean) => bean.name).sort()).toEqual(
    expect.arrayContaining([
      'appConfig',
      'clock',
      'groovyOrderService',
      'inMemoryOrderRepository',
      'kotlinOrderService',
      'orderController',
      'orderService'
    ])
  )

  const injectionPosition = positionOf(
    serviceSource.content,
    serviceSource.content.lastIndexOf('OrderRepository orderRepository')
  )
  const injectionTargets = await orcaPage.evaluate(
    async (args) => {
      return window.api.codeIntelligence.springBeanAt({
        ...args,
        filePath: args.filePath,
        position: args.position
      })
    },
    { ...workspace, filePath: orderServicePath, position: injectionPosition }
  )
  expect(injectionTargets.type).toBe('springBeanAt')
  if (injectionTargets.type !== 'springBeanAt') {
    throw new Error('unexpected result')
  }
  expect(injectionTargets.result.matches.map((match) => match.bean.name)).toContain(
    'inMemoryOrderRepository'
  )

  await orcaPage.evaluate(() => {
    const state = window.__store!.getState()
    state.setRightSidebarOpen(true)
    state.setRightSidebarTab('spring')
  })
  await expect(orcaPage.getByText('orderService', { exact: true }).first()).toBeVisible({
    timeout: 30_000
  })

  await orcaPage.evaluate(
    (args) => {
      const state = window.__store!.getState()
      const fileId = state.openFile(
        {
          filePath: args.filePath,
          relativePath: args.relativePath,
          worktreeId: args.worktreeId,
          language: 'java',
          mode: 'edit'
        },
        { focusEditor: true }
      )
      state.setPendingEditorReveal({
        filePath: args.filePath,
        fileId,
        line: args.position.line,
        column: args.position.column,
        matchLength: 0
      })
    },
    {
      ...workspace,
      filePath: orderServicePath,
      relativePath: path.join(DEMO_MAIN, 'OrderService.java'),
      position: savePosition
    }
  )
  await expect(orcaPage.locator('.monaco-editor').first()).toBeVisible({ timeout: 30_000 })
  await expect
    .poll(() => orcaPage.evaluate(() => window.__store!.getState().pendingEditorReveal === null), {
      timeout: 10_000
    })
    .toBe(true)
  await orcaPage.keyboard.press('F12')
  await expect(
    orcaPage.locator('.editor-header-path').filter({ hasText: 'OrderRepository.java' })
  ).toBeVisible({ timeout: 30_000 })
  await expect
    .poll(() => orcaPage.evaluate(() => window.__monacoEditorE2E?.filePath ?? null), {
      timeout: 10_000
    })
    .toBe(repositoryPath)
  await expect
    .poll(() => orcaPage.evaluate(() => window.__store!.getState().pendingEditorReveal === null), {
      timeout: 10_000
    })
    .toBe(true)

  await orcaPage.keyboard.press('Shift+F12')
  await expect(orcaPage.locator('[data-slot="command-dialog-content"]')).toBeVisible({
    timeout: 10_000
  })
  await orcaPage.keyboard.press('Escape')
  await focusEditor(orcaPage)

  await orcaPage.keyboard.press(process.platform === 'darwin' ? 'Meta+F12' : 'Control+F12')
  await expect(orcaPage.locator('.quick-input-widget')).toBeVisible({ timeout: 10_000 })
  await orcaPage.keyboard.press('Escape')

  await orcaPage.keyboard.press(
    process.platform === 'darwin' ? 'Meta+Shift+F12' : 'Control+Shift+F12'
  )
  await expect(orcaPage.locator('[data-slot="command-dialog-content"]')).toBeVisible({
    timeout: 10_000
  })
  await orcaPage.locator('[data-slot="command-input"]').fill('OrderService')
  await expect(
    orcaPage.locator('[cmdk-item]').filter({ hasText: 'OrderService' }).first()
  ).toBeVisible({
    timeout: 10_000
  })
})
