import { createHash } from 'node:crypto'
import { access, mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { unzipSync } from 'fflate'
import { getProfileUserDataPath } from '../../orca-profiles/profile-storage-paths'
import { runMaven, type MavenCommandSettings } from './maven-process'

export function getDependencySourceRoot(): string {
  return path.join(getProfileUserDataPath(), 'java-tooling', 'dependency-sources')
}

async function exists(candidate: string): Promise<boolean> {
  try {
    await access(candidate)
    return true
  } catch {
    return false
  }
}

function sourceJarFor(jarPath: string): string {
  return jarPath.endsWith('.jar') ? `${jarPath.slice(0, -4)}-sources.jar` : `${jarPath}-sources.jar`
}

function safeEntryPath(directory: string, entry: string): string | null {
  const normalized = entry.replace(/\\/g, '/')
  if (normalized.startsWith('/') || normalized.split('/').includes('..')) {
    return null
  }
  const resolved = path.resolve(directory, normalized)
  return resolved.startsWith(`${directory}${path.sep}`) ? resolved : null
}

async function extractSources(jarPath: string, sourceJar: string): Promise<string[]> {
  const [jarStat, sourceStat] = await Promise.all([stat(jarPath), stat(sourceJar)])
  const cacheKey = createHash('sha1')
    .update(`${jarPath}:${jarStat.mtimeMs}:${sourceStat.mtimeMs}`)
    .digest('hex')
    .slice(0, 20)
  const directory = path.join(getDependencySourceRoot(), cacheKey)
  const manifestPath = path.join(directory, 'manifest.json')
  if (await exists(manifestPath)) {
    try {
      const manifest: unknown = JSON.parse(await readFile(manifestPath, 'utf8'))
      if (Array.isArray(manifest)) {
        return manifest.filter((entry): entry is string => typeof entry === 'string')
      }
    } catch {
      // A truncated cache is rebuilt below.
    }
  }
  const entries = unzipSync(new Uint8Array(await readFile(sourceJar)))
  const files: string[] = []
  for (const [entry, bytes] of Object.entries(entries)) {
    if (!entry.endsWith('.java') && !entry.endsWith('.kt')) {
      continue
    }
    const target = safeEntryPath(directory, entry)
    if (!target) {
      continue
    }
    await mkdir(path.dirname(target), { recursive: true })
    await writeFile(target, bytes)
    files.push(target)
  }
  await mkdir(directory, { recursive: true })
  await writeFile(manifestPath, JSON.stringify(files), 'utf8')
  return files
}

export type DependencySourceIndex = {
  files: string[]
  byJar: Record<string, string[]>
  sourceJarByJar: Record<string, string>
}

/** Extract source jars into a profile cache; F12 can then open real dependency source files. */
export async function ensureDependencySources(
  program: string,
  rootPomPath: string,
  classpath: readonly string[],
  settings?: MavenCommandSettings
): Promise<DependencySourceIndex> {
  const jars = classpath.filter((entry) => entry.endsWith('.jar'))
  const sourceJars = jars.map(sourceJarFor)
  let missingSources = false
  for (const sourceJar of sourceJars) {
    if (!(await exists(sourceJar))) {
      missingSources = true
      break
    }
  }
  if (missingSources) {
    await runMaven(
      program,
      path.dirname(rootPomPath),
      ['-q', 'dependency:sources', '-DincludeScope=runtime'],
      settings
    ).catch(() => undefined)
  }
  const files: string[] = []
  const byJar: Record<string, string[]> = {}
  const sourceJarByJar: Record<string, string> = {}
  for (let index = 0; index < jars.length; index += 1) {
    const sourceJar = sourceJars[index]
    if (await exists(sourceJar)) {
      try {
        const extracted = await extractSources(jars[index], sourceJar)
        files.push(...extracted)
        byJar[jars[index]] = extracted
        sourceJarByJar[jars[index]] = sourceJar
      } catch {
        // A malformed or missing source jar must not fail Maven project import.
      }
    }
  }
  return { files, byJar, sourceJarByJar }
}
