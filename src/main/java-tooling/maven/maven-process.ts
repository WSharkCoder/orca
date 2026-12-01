import { access, mkdtemp, readFile, rm } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { runProcess } from '@orca/process-host'

async function isFile(candidate: string): Promise<boolean> {
  try {
    await access(candidate)
    return true
  } catch {
    return false
  }
}

export async function resolveMavenProgram(rootPath: string): Promise<string> {
  const wrapper = path.join(rootPath, process.platform === 'win32' ? 'mvnw.cmd' : 'mvnw')
  if (await isFile(wrapper)) {
    return wrapper
  }
  return process.platform === 'win32' ? 'mvn.cmd' : 'mvn'
}

export type MavenProcessResult = {
  code: number | null
  stdout: string
  stderr: string
}

export async function runMaven(
  program: string,
  rootPath: string,
  args: readonly string[],
  timeoutMs = 10 * 60 * 1000
): Promise<MavenProcessResult> {
  const result = await runProcess(
    {
      program,
      args: ['-B', ...args],
      cwd: rootPath,
      timeoutMs,
      env: process.env,
      maxOutputBytes: 4 * 1024 * 1024
    },
    'tail'
  )
  return { code: result.code, stdout: result.stdout, stderr: result.stderr }
}

export async function buildMavenClasspath(program: string, pomPath: string): Promise<string[]> {
  const temporary = await mkdtemp(path.join(os.tmpdir(), 'orca-maven-classpath-'))
  const outputFile = path.join(temporary, 'classpath.txt')
  try {
    const result = await runMaven(program, path.dirname(pomPath), [
      '-f',
      pomPath,
      '-q',
      'dependency:build-classpath',
      `-Dmdep.outputFile=${outputFile}`
    ])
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
  pomPath: string
): Promise<MavenProcessResult> {
  return runMaven(program, path.dirname(pomPath), ['-DskipTests', 'package'])
}
