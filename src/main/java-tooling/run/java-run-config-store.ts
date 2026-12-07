import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { getProfileUserDataPath } from '../../orca-profiles/profile-storage-paths'
import type { MavenProjectModel } from '../../../shared/java-tooling/maven/maven-project-model'
import type {
  JavaRunConfiguration,
  JavaSpringBootConfiguration
} from '../../../shared/java-tooling/run/java-run-configuration'
import { discoverJavaRuntimeDefaults } from './java-runtime-discovery'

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

function normalizeEnv(value: Record<string, string> | undefined): Record<string, string> {
  return Object.fromEntries(
    Object.entries(value ?? {}).filter(
      ([key, entry]) => key.trim().length > 0 && typeof entry === 'string'
    )
  )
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
  model: MavenProjectModel | null,
  runtimes: { jdkHome: string; tomcatHome: string }
): JavaRunConfiguration {
  const pomPath = modulePom(model, rootPath)
  const artifactId =
    model?.modules.find((module) => module.pomPath === pomPath)?.artifactId ??
    path.basename(rootPath)
  return {
    worktreeId,
    activeTarget: 'tomcat',
    name: artifactId,
    modulePomPath: pomPath,
    tomcatHome: runtimes.tomcatHome,
    jdkHome: runtimes.jdkHome,
    contextPath: `/${artifactId}`,
    httpPort: 8080,
    debugPort: 5005,
    vmOptions: '',
    environmentVariables: {},
    springBoot: {
      name: 'DemoApplication',
      modulePomPath: pomPath,
      mainClass: '',
      jdkHome: runtimes.jdkHome,
      httpPort: 8080,
      debugPort: 5005,
      vmOptions: '-Xmx512m',
      programArguments: '',
      activeProfiles: '',
      environmentVariables: {}
    }
  }
}

function normalizeSpringBoot(
  input: JavaSpringBootConfiguration | undefined,
  fallback: JavaSpringBootConfiguration
): JavaSpringBootConfiguration {
  return {
    name: input?.name?.trim() || fallback.name,
    modulePomPath: input?.modulePomPath || fallback.modulePomPath,
    mainClass: input?.mainClass?.trim() ?? fallback.mainClass,
    jdkHome: input?.jdkHome?.trim() || fallback.jdkHome,
    httpPort: settlePort(input?.httpPort ?? fallback.httpPort, fallback.httpPort),
    debugPort: settlePort(input?.debugPort ?? fallback.debugPort, fallback.debugPort),
    vmOptions: input?.vmOptions ?? fallback.vmOptions,
    programArguments: input?.programArguments ?? fallback.programArguments,
    activeProfiles: input?.activeProfiles ?? fallback.activeProfiles,
    environmentVariables: normalizeEnv(input?.environmentVariables)
  }
}

function normalizeConfig(
  worktreeId: string,
  input: JavaRunConfiguration,
  fallback: JavaRunConfiguration
): JavaRunConfiguration {
  return {
    worktreeId,
    activeTarget: input.activeTarget === 'spring-boot' ? 'spring-boot' : 'tomcat',
    name: input.name.trim() || fallback.name,
    modulePomPath: input.modulePomPath || fallback.modulePomPath,
    tomcatHome: input.tomcatHome.trim() || fallback.tomcatHome,
    jdkHome: input.jdkHome?.trim() || fallback.jdkHome,
    contextPath: normalizeContextPath(input.contextPath),
    httpPort: settlePort(input.httpPort, fallback.httpPort),
    debugPort: settlePort(input.debugPort, fallback.debugPort),
    vmOptions: input.vmOptions,
    environmentVariables: normalizeEnv(input.environmentVariables),
    springBoot: normalizeSpringBoot(input.springBoot, fallback.springBoot!)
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
    const runtimes = await discoverJavaRuntimeDefaults()
    const fallback = defaultConfig(worktreeId, rootPath, model, runtimes)
    return stored ? normalizeConfig(worktreeId, stored, fallback) : fallback
  }

  async save(
    worktreeId: string,
    rootPath: string,
    model: MavenProjectModel | null,
    input: JavaRunConfiguration
  ): Promise<JavaRunConfiguration> {
    const runtimes = await discoverJavaRuntimeDefaults()
    const fallback = defaultConfig(worktreeId, rootPath, model, runtimes)
    const config = normalizeConfig(worktreeId, input, fallback)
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
