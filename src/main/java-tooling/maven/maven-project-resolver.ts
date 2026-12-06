import { access } from 'node:fs/promises'
import path from 'node:path'
import type {
  MavenModuleModel,
  MavenProjectModel
} from '../../../shared/java-tooling/maven/maven-project-model'
import { ensureDependencySources } from './dependency-sources'
import {
  buildMavenClasspath,
  resolveMavenProgram,
  type MavenCommandSettings
} from './maven-process'
import { readMavenPom, type MavenPom } from './maven-pom'

async function exists(candidate: string): Promise<boolean> {
  try {
    await access(candidate)
    return true
  } catch {
    return false
  }
}

function moduleModel(pom: MavenPom): MavenModuleModel {
  return {
    pomPath: pom.pomPath,
    artifactId: pom.artifactId,
    packaging: pom.packaging,
    sourceRoots: pom.sourceRoots,
    testSourceRoots: pom.testSourceRoots,
    warPath: null
  }
}

/** Derives Maven coordinates from the local repository layout: group/path/artifact/version/file. */
export function mavenCoordinates(jarPath: string): {
  groupId: string
  artifactId: string
  version: string
} {
  const normalized = jarPath.replace(/\\/g, '/')
  const marker = normalized.lastIndexOf('/repository/')
  const relative = marker === -1 ? normalized : normalized.slice(marker + '/repository/'.length)
  const segments = relative.split('/')
  if (segments.length >= 4) {
    const version = segments.at(-2) ?? ''
    const artifactId = segments.at(-3) ?? ''
    const groupId = segments.slice(0, -3).join('.')
    if (groupId && artifactId && version) {
      return { groupId, artifactId, version }
    }
  }
  const name = segments.at(-1)?.replace(/\.jar$/i, '') ?? jarPath
  return { groupId: '', artifactId: name, version: '' }
}

async function collectPoms(pomPath: string, seen: Set<string>, result: MavenPom[]): Promise<void> {
  const resolved = path.resolve(pomPath)
  if (seen.has(resolved)) {
    return
  }
  seen.add(resolved)
  const pom = await readMavenPom(resolved)
  result.push(pom)
  for (const modulePath of pom.modulePaths) {
    await collectPoms(path.join(modulePath, 'pom.xml'), seen, result)
  }
}

function firstErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export class MavenProjectResolver {
  private readonly models = new Map<string, MavenProjectModel>()

  get(worktreeId: string): MavenProjectModel | null {
    return this.models.get(worktreeId) ?? null
  }

  async resolve(
    worktreeId: string,
    rootPath: string,
    settings?: MavenCommandSettings
  ): Promise<MavenProjectModel> {
    const pomPath = path.join(rootPath, 'pom.xml')
    if (!(await exists(pomPath))) {
      const missing: MavenProjectModel = {
        rootPath,
        pomPath,
        modules: [],
        classpath: [],
        status: 'failed',
        error: 'No pom.xml found at the workspace root.'
      }
      this.models.set(worktreeId, missing)
      return missing
    }

    const resolving: MavenProjectModel = {
      rootPath,
      pomPath,
      modules: [],
      classpath: [],
      status: 'resolving'
    }
    this.models.set(worktreeId, resolving)

    try {
      const program = await resolveMavenProgram(rootPath, settings)
      const poms: MavenPom[] = []
      await collectPoms(pomPath, new Set(), poms)
      const classpath: string[] = []
      for (const pom of poms) {
        const entries = await buildMavenClasspath(program, pom.pomPath, settings)
        for (const entry of entries) {
          if (!classpath.includes(entry)) {
            classpath.push(entry)
          }
        }
      }
      const sourceIndex = await ensureDependencySources(
        program,
        pomPath,
        classpath,
        settings
      ).catch(() => ({
        files: [],
        byJar: {},
        sourceJarByJar: {}
      }))
      const dependencies = classpath.map((jarPath) => ({
        jarPath,
        name: path.basename(jarPath).replace(/\.jar$/i, ''),
        ...mavenCoordinates(jarPath),
        sourceJarPath: sourceIndex.sourceJarByJar[jarPath] ?? null,
        sourceFiles: sourceIndex.byJar[jarPath] ?? []
      }))
      const model: MavenProjectModel = {
        rootPath,
        pomPath,
        modules: poms.map(moduleModel),
        classpath,
        dependencies,
        dependencySourceFiles: sourceIndex.files,
        status: 'ready',
        resolvedAt: Date.now()
      }
      this.models.set(worktreeId, model)
      return model
    } catch (error) {
      const failed: MavenProjectModel = {
        ...resolving,
        status: 'failed',
        error: firstErrorMessage(error)
      }
      this.models.set(worktreeId, failed)
      return failed
    }
  }

  dispose(worktreeId: string): void {
    this.models.delete(worktreeId)
  }
}
