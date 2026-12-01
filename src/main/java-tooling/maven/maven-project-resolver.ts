import { access } from 'node:fs/promises'
import path from 'node:path'
import type {
  MavenModuleModel,
  MavenProjectModel
} from '../../../shared/java-tooling/maven/maven-project-model'
import { ensureDependencySources } from './dependency-sources'
import { buildMavenClasspath, resolveMavenProgram } from './maven-process'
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

  async resolve(worktreeId: string, rootPath: string): Promise<MavenProjectModel> {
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
      const program = await resolveMavenProgram(rootPath)
      const poms: MavenPom[] = []
      await collectPoms(pomPath, new Set(), poms)
      const classpath: string[] = []
      for (const pom of poms) {
        const entries = await buildMavenClasspath(program, pom.pomPath)
        for (const entry of entries) {
          if (!classpath.includes(entry)) {
            classpath.push(entry)
          }
        }
      }
      const dependencySourceFiles = await ensureDependencySources(
        program,
        pomPath,
        classpath
      ).catch(() => [])
      const model: MavenProjectModel = {
        rootPath,
        pomPath,
        modules: poms.map(moduleModel),
        classpath,
        dependencySourceFiles,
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
