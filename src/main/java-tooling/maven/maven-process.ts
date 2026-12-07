import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { runProcess } from '@orca/process-host'
import type { JavaMavenSettings } from '../../../shared/java-tooling/maven/maven-settings'

export type MavenCommandSettings = Pick<
  JavaMavenSettings,
  'mavenHome' | 'userSettingsPath' | 'localRepository' | 'offline'
>

async function isFile(candidate: string): Promise<boolean> {
  try {
    return (await stat(candidate)).isFile()
  } catch {
    return false
  }
}

export async function resolveMavenProgram(
  rootPath: string,
  settings?: MavenCommandSettings
): Promise<string> {
  const configured = settings?.mavenHome?.trim()
  if (configured) {
    if (await isFile(configured)) {
      return configured
    }
    return path.join(configured, 'bin', process.platform === 'win32' ? 'mvn.cmd' : 'mvn')
  }
  const wrapper = path.join(rootPath, process.platform === 'win32' ? 'mvnw.cmd' : 'mvnw')
  if (await isFile(wrapper)) {
    return wrapper
  }
  return process.platform === 'win32' ? 'mvn.cmd' : 'mvn'
}

export function mavenSettingsArgs(settings?: MavenCommandSettings): string[] {
  if (!settings) {
    return []
  }
  const args: string[] = []
  if (settings.offline) {
    args.push('-o')
  }
  if (settings.userSettingsPath?.trim()) {
    args.push('-s', settings.userSettingsPath.trim())
  }
  if (settings.localRepository?.trim()) {
    args.push(`-Dmaven.repo.local=${settings.localRepository.trim()}`)
  }
  return args
}

export type MavenProcessResult = {
  code: number | null
  stdout: string
  stderr: string
}

export type MavenOutputListener = (stream: 'stdout' | 'stderr', text: string) => void

export async function runMaven(
  program: string,
  rootPath: string,
  args: readonly string[],
  settings?: MavenCommandSettings,
  timeoutMs = 10 * 60 * 1000,
  onOutput?: MavenOutputListener
): Promise<MavenProcessResult> {
  const result = await runProcess(
    {
      program,
      args: ['-B', ...mavenSettingsArgs(settings), ...args],
      cwd: rootPath,
      timeoutMs,
      env: process.env,
      maxOutputBytes: 4 * 1024 * 1024,
      onStdout: onOutput ? (chunk) => onOutput('stdout', chunk.toString()) : undefined,
      onStderr: onOutput ? (chunk) => onOutput('stderr', chunk.toString()) : undefined
    },
    'tail'
  )
  return { code: result.code, stdout: result.stdout, stderr: result.stderr }
}

export async function buildMavenClasspath(
  program: string,
  pomPath: string,
  settings?: MavenCommandSettings
): Promise<string[]> {
  const temporary = await mkdtemp(path.join(os.tmpdir(), 'orca-maven-classpath-'))
  const outputFile = path.join(temporary, 'classpath.txt')
  try {
    const result = await runMaven(
      program,
      path.dirname(pomPath),
      ['-f', pomPath, '-q', 'dependency:build-classpath', `-Dmdep.outputFile=${outputFile}`],
      settings
    )
    if (result.code !== 0) {
      throw new Error(
        result.stderr.trim() || result.stdout.trim() || 'Maven dependency resolution failed'
      )
    }
    const content = await readFile(outputFile, 'utf8')
    return content
      .split(path.delimiter)
      .map((entry) => entry.trim())
      .filter(Boolean)
  } finally {
    await rm(temporary, { recursive: true, force: true })
  }
}

export async function packageMavenArtifacts(
  program: string,
  pomPath: string,
  settings?: MavenCommandSettings
): Promise<MavenProcessResult> {
  return runMaven(program, path.dirname(pomPath), ['-DskipTests', 'package'], settings)
}
