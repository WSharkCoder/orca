import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { getProfileUserDataPath } from '../../orca-profiles/profile-storage-paths'
import type { MavenProjectModel } from '../../../shared/java-tooling/maven/maven-project-model'
import type { JavaRunConfiguration } from '../../../shared/java-tooling/run/java-run-configuration'

type StoredConfigs = Record<string, JavaRunConfiguration>

function configPath(): string {
  return path.join(getProfileUserDataPath(), 'java-tooling', 'run-configs.json')
}

function normalizeContextPath(value: string): string {
  const trimmed = value.trim()
  if (!trimmed || trimmed === '/') {
    return '/'
  }
  return `/${trimmed.replace(/^\/+|\/+$/g, '')}`
}

function settlePort(value: number, fallback: number): number {
  return Number.isInteger(value) && value > 0 && value < 65536 ? value : fallback
}

function modulePom(model: MavenProjectModel | null, rootPath: string): string {
  return (
    model?.modules.find((module) => module.packaging === 'war')?.pomPath ??
    model?.modules[0]?.pomPath ??
    path.join(rootPath, 'pom.xml')
  )
}

function defaultConfig(
  worktreeId: string,
  rootPath: string,
  model: MavenProjectModel | null
): JavaRunConfiguration {
  const pomPath = modulePom(model, rootPath)
  const artifactId =
    model?.modules.find((module) => module.pomPath === pomPath)?.artifactId ??
    path.basename(rootPath)
  return {
    worktreeId,
    name: artifactId,
    modulePomPath: pomPath,
    tomcatHome: process.env.CATALINA_HOME ?? '',
    contextPath: `/${artifactId}`,
    httpPort: 8080,
    debugPort: 5005,
    vmOptions: ''
  }
}

function normalizeConfig(
  worktreeId: string,
  rootPath: string,
  model: MavenProjectModel | null,
  input: JavaRunConfiguration
): JavaRunConfiguration {
  const fallback = defaultConfig(worktreeId, rootPath, model)
  return {
    worktreeId,
    name: input.name.trim() || fallback.name,
    modulePomPath: input.modulePomPath || fallback.modulePomPath,
    tomcatHome: input.tomcatHome.trim() || fallback.tomcatHome,
    contextPath: normalizeContextPath(input.contextPath),
    httpPort: settlePort(input.httpPort, fallback.httpPort),
    debugPort: settlePort(input.debugPort, fallback.debugPort),
    vmOptions: input.vmOptions
  }
}

async function readAll(): Promise<StoredConfigs> {
  try {
    const content = await readFile(configPath(), 'utf8')
    const parsed: unknown = JSON.parse(content)
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: each entry is validated by normalizeConfig before use.
    return parsed && typeof parsed === 'object' ? (parsed as StoredConfigs) : {}
  } catch {
    return {}
  }
}

export class JavaRunConfigStore {
  async get(
    worktreeId: string,
    rootPath: string,
    model: MavenProjectModel | null
  ): Promise<JavaRunConfiguration> {
    const stored = (await readAll())[worktreeId]
    return stored
      ? normalizeConfig(worktreeId, rootPath, model, stored)
      : defaultConfig(worktreeId, rootPath, model)
  }

  async save(
    worktreeId: string,
    rootPath: string,
    model: MavenProjectModel | null,
    input: JavaRunConfiguration
  ): Promise<JavaRunConfiguration> {
    const config = normalizeConfig(worktreeId, rootPath, model, input)
    const all = await readAll()
    all[worktreeId] = config
    const file = configPath()
    await mkdir(path.dirname(file), { recursive: true })
    const temporary = `${file}.tmp`
    await writeFile(temporary, `${JSON.stringify(all, null, 2)}\n`, 'utf8')
    await rename(temporary, file)
    return config
  }
}
