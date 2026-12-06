import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import type { MavenProjectModel } from '../../../shared/java-tooling/maven/maven-project-model'
import type { JavaMavenSettings } from '../../../shared/java-tooling/maven/maven-settings'
import type { JavaDebugSession } from './java-debug-session'
import { resolveMavenProgram, runMaven } from '../maven/maven-process'

type ClassFile = { filePath: string; className: string }

async function classFilesIn(directory: string): Promise<string[]> {
  try {
    const entries = await readdir(directory, { withFileTypes: true })
    const files: string[] = []
    for (const entry of entries) {
      const child = path.join(directory, entry.name)
      if (entry.isDirectory()) {
        files.push(...(await classFilesIn(child)))
      } else if (entry.isFile() && entry.name.endsWith('.class')) {
        files.push(child)
      }
    }
    return files
  } catch {
    return []
  }
}

function classOutputRoots(model: MavenProjectModel): string[] {
  return model.modules
    .filter((module) => module.packaging !== 'pom')
    .map((module) => path.join(path.dirname(module.pomPath), 'target', 'classes'))
}

function classNameFor(root: string, filePath: string): string | null {
  const relative = path.relative(root, filePath).replace(/\\/g, '/')
  if (relative.startsWith('..') || !relative.endsWith('.class')) {
    return null
  }
  const className = relative.slice(0, -'.class'.length).replace(/\//g, '.')
  if (className.endsWith('module-info') || className.endsWith('package-info')) {
    return null
  }
  return className
}

async function discover(model: MavenProjectModel): Promise<ClassFile[]> {
  const classes: ClassFile[] = []
  for (const root of classOutputRoots(model)) {
    for (const filePath of await classFilesIn(root)) {
      const className = classNameFor(root, filePath)
      if (className) {
        classes.push({ filePath, className })
      }
    }
  }
  return classes
}

async function hashFiles(files: readonly ClassFile[]): Promise<Map<string, string>> {
  const hashes = new Map<string, string>()
  for (const file of files) {
    try {
      hashes.set(
        file.filePath,
        createHash('sha1')
          .update(await readFile(file.filePath))
          .digest('hex')
      )
    } catch {
      // A class can disappear between discovery and hashing.
    }
  }
  return hashes
}

/** Recompiles Maven modules and hot-swaps changed classes into the running JDWP target. */
export class MavenClassReloader {
  private readonly snapshots = new Map<string, Map<string, string>>()

  async capture(worktreeId: string, model: MavenProjectModel): Promise<void> {
    const files = await discover(model)
    this.snapshots.set(worktreeId, await hashFiles(files))
  }

  clear(worktreeId: string): void {
    this.snapshots.delete(worktreeId)
  }

  async reload(args: {
    worktreeId: string
    model: MavenProjectModel
    settings?: JavaMavenSettings
    session: JavaDebugSession
  }): Promise<{ changed: number; redefined: number; failed: number }> {
    const program = await resolveMavenProgram(args.model.rootPath, args.settings)
    const compiled = await runMaven(
      program,
      path.dirname(args.model.pomPath),
      ['-f', args.model.pomPath, '-q', '-DskipTests', 'compile'],
      args.settings,
      10 * 60 * 1000
    )
    if (compiled.code !== 0) {
      throw new Error(
        compiled.stderr.trim() || compiled.stdout.trim() || 'Maven compilation failed.'
      )
    }
    const files = await discover(args.model)
    const next = await hashFiles(files)
    const previous = this.snapshots.get(args.worktreeId) ?? new Map<string, string>()
    const changed = files.filter((file) => previous.get(file.filePath) !== next.get(file.filePath))
    let redefined = 0
    for (let index = 0; index < changed.length; index += 25) {
      const chunk = changed.slice(index, index + 25)
      const entries = await Promise.all(
        chunk.map(async (file) => ({
          className: file.className,
          bytes: await readFile(file.filePath)
        }))
      )
      redefined += await args.session.redefineClasses(entries)
    }
    this.snapshots.set(args.worktreeId, next)
    return { changed: changed.length, redefined, failed: changed.length - redefined }
  }
}
