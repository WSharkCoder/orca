import { access, readFile } from 'node:fs/promises'
import path from 'node:path'
import { DOMParser } from '@xmldom/xmldom'

export type MavenPom = {
  pomPath: string
  artifactId: string
  packaging: string
  modulePaths: string[]
  sourceRoots: string[]
  testSourceRoots: string[]
  outputDirectory: string
  finalName: string
}

const CONVENTIONAL_SOURCE_ROOTS = ['src/main/java', 'src/main/kotlin', 'src/main/groovy']
const CONVENTIONAL_TEST_ROOTS = ['src/test/java', 'src/test/kotlin', 'src/test/groovy']

function isElement(node: Node | null): node is Element {
  return node?.nodeType === 1
}

function directChild(element: Element, name: string): Element | null {
  for (let index = 0; index < element.childNodes.length; index += 1) {
    const child = element.childNodes.item(index)
    if (isElement(child) && child.tagName === name) {
      return child
    }
  }
  return null
}

function childText(element: Element, name: string): string | null {
  return directChild(element, name)?.textContent?.trim() || null
}

async function existing(root: string, candidates: readonly string[]): Promise<string[]> {
  const found: string[] = []
  for (const relative of candidates) {
    try {
      await access(path.join(root, relative))
      found.push(path.join(root, relative))
    } catch {
      // Optional source roots disappear for projects that do not use the language.
    }
  }
  return found
}

function modulePathsFrom(root: string, project: Element): string[] {
  const modules = directChild(project, 'modules')
  if (!modules) {
    return []
  }
  const result: string[] = []
  for (let index = 0; index < modules.childNodes.length; index += 1) {
    const child = modules.childNodes.item(index)
    if (isElement(child) && child.tagName === 'module') {
      const value = child.textContent?.trim()
      if (value) {
        result.push(path.resolve(root, value))
      }
    }
  }
  return result
}

export async function readMavenPom(pomPath: string): Promise<MavenPom> {
  const source = await readFile(pomPath, 'utf8')
  const document = new DOMParser({
    errorHandler: {
      warning: () => {},
      error: (message) => {
        throw new Error(message)
      },
      fatalError: (message) => {
        throw new Error(message)
      }
    }
  }).parseFromString(source, 'text/xml')
  const project = document.documentElement
  if (!project || project.tagName !== 'project') {
    throw new Error('Not a Maven project')
  }
  const root = path.dirname(pomPath)
  const artifactId = childText(project, 'artifactId') ?? path.basename(root)
  const build = directChild(project, 'build')
  const customSource = build ? childText(build, 'sourceDirectory') : null
  const customTestSource = build ? childText(build, 'testSourceDirectory') : null
  const sourceRoots = customSource
    ? [path.resolve(root, customSource)]
    : await existing(root, CONVENTIONAL_SOURCE_ROOTS)
  const testSourceRoots = customTestSource
    ? [path.resolve(root, customTestSource)]
    : await existing(root, CONVENTIONAL_TEST_ROOTS)
  const outputDirectory = path.resolve(
    root,
    (build ? childText(build, 'outputDirectory') : null) ?? 'target/classes'
  )
  const finalName = (build ? childText(build, 'finalName') : null) ?? artifactId
  return {
    pomPath,
    artifactId,
    packaging: childText(project, 'packaging') ?? 'jar',
    modulePaths: modulePathsFrom(root, project),
    sourceRoots,
    testSourceRoots,
    outputDirectory,
    finalName
  }
}
