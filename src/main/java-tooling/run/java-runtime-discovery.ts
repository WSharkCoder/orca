import { readdir, realpath, stat } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type {
  JavaRuntimeCandidate,
  JavaRuntimeCandidates,
  JavaRuntimeKind,
  JavaRuntimeSource
} from '../../../shared/java-tooling/run/java-runtime-candidate'

type Candidate = Omit<JavaRuntimeCandidate, 'preferred'> & { sdkmanCurrent?: boolean }

const isWindows = process.platform === 'win32'

async function isFile(candidate: string): Promise<boolean> {
  try {
    return (await stat(candidate)).isFile()
  } catch {
    return false
  }
}

async function readDirectory(directory: string): Promise<string[]> {
  try {
    return await readdir(directory)
  } catch {
    return []
  }
}

async function resolveRealPath(candidate: string): Promise<string | null> {
  try {
    return await realpath(candidate)
  } catch {
    return null
  }
}

async function isRuntimeHome(kind: JavaRuntimeKind, candidate: string): Promise<boolean> {
  if (kind === 'jdk') {
    return isFile(path.join(candidate, 'bin', isWindows ? 'java.exe' : 'java'))
  }
  return (
    (await isFile(path.join(candidate, 'bin', 'catalina.sh'))) ||
    (await isFile(path.join(candidate, 'bin', 'catalina.bat')))
  )
}

function versionParts(value: string): number[] {
  return (value.match(/\d+/g) ?? []).map(Number)
}

function compareVersions(left: string, right: string): number {
  const a = versionParts(left)
  const b = versionParts(right)
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const difference = (b[index] ?? 0) - (a[index] ?? 0)
    if (difference !== 0) {
      return difference
    }
  }
  return 0
}

function sdkmanRoot(): string {
  return process.env.SDKMAN_DIR?.trim() || path.join(os.homedir(), '.sdkman')
}

function sdkmanCandidateDirectory(kind: JavaRuntimeKind): string {
  return path.join(sdkmanRoot(), 'candidates', kind === 'jdk' ? 'java' : 'tomcat')
}

function candidateLabel(version: string, source: JavaRuntimeSource): string {
  const origin =
    source === 'sdkman' ? 'SDKMAN' : source === 'environment' ? 'Environment' : 'System'
  return `${version} · ${origin}`
}

async function scanSdkman(kind: JavaRuntimeKind): Promise<Candidate[]> {
  const directory = sdkmanCandidateDirectory(kind)
  const current = await resolveRealPath(path.join(directory, 'current'))
  const versions = await readDirectory(directory)
  const candidates: Candidate[] = []
  for (const version of versions) {
    if (version === 'current') {
      continue
    }
    const home = path.join(directory, version)
    const resolved = await resolveRealPath(home)
    if (!resolved || !(await isRuntimeHome(kind, resolved))) {
      continue
    }
    candidates.push({
      path: resolved,
      label: candidateLabel(version, 'sdkman'),
      version,
      source: 'sdkman',
      sdkmanCurrent: current !== null && resolved === current
    })
  }
  if (current && !candidates.some((candidate) => candidate.path === current)) {
    if (await isRuntimeHome(kind, current)) {
      candidates.push({
        path: current,
        label: candidateLabel(path.basename(current), 'sdkman'),
        version: path.basename(current),
        source: 'sdkman',
        sdkmanCurrent: true
      })
    }
  }
  return candidates.sort((left, right) => compareVersions(left.version, right.version))
}

async function environmentCandidate(kind: JavaRuntimeKind): Promise<Candidate | null> {
  const variable = kind === 'jdk' ? 'JAVA_HOME' : 'CATALINA_HOME'
  const value = process.env[variable]?.trim()
  if (!value) {
    return null
  }
  const resolved = await resolveRealPath(value)
  if (!resolved || !(await isRuntimeHome(kind, resolved))) {
    return null
  }
  const version = runtimeVersion(resolved)
  return {
    path: resolved,
    label: candidateLabel(version, 'environment'),
    version,
    source: 'environment'
  }
}

function runtimeVersion(home: string): string {
  const base = path.basename(home)
  if (/^(home|libexec|current)$/i.test(base)) {
    const parent = path.basename(path.dirname(home))
    return parent === 'Contents' ? path.basename(path.dirname(path.dirname(home))) : parent
  }
  return base.replace(/^apache-tomcat-/i, '')
}

async function windowsCandidates(kind: JavaRuntimeKind, directories: string[]): Promise<void> {
  const roots = [process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(
    (root): root is string => Boolean(root)
  )
  for (const root of roots) {
    if (kind === 'jdk') {
      for (const vendor of ['Java', 'Eclipse Adoptium', 'Microsoft', 'BellSoft']) {
        for (const entry of await readDirectory(path.join(root, vendor))) {
          directories.push(path.join(root, vendor, entry))
        }
      }
    } else {
      for (const entry of await readDirectory(path.join(root, 'Apache Software Foundation'))) {
        if (/^tomcat/i.test(entry)) {
          directories.push(path.join(root, 'Apache Software Foundation', entry))
        }
      }
    }
  }
}

async function systemCandidates(kind: JavaRuntimeKind): Promise<Candidate[]> {
  const directories: string[] = []
  if (kind === 'jdk') {
    const macHomes = [
      '/Library/Java/JavaVirtualMachines',
      path.join(os.homedir(), 'Library/Java/JavaVirtualMachines')
    ]
    for (const root of macHomes) {
      for (const entry of await readDirectory(root)) {
        directories.push(path.join(root, entry, 'Contents', 'Home'))
      }
    }
    for (const root of [
      path.join(os.homedir(), '.jdks'),
      '/usr/lib/jvm',
      '/usr/java',
      '/opt/java'
    ]) {
      for (const entry of await readDirectory(root)) {
        directories.push(path.join(root, entry))
      }
    }
    directories.push(
      '/opt/homebrew/opt/openjdk/libexec/openjdk.jdk/Contents/Home',
      '/usr/local/opt/openjdk/libexec/openjdk.jdk/Contents/Home'
    )
  } else {
    directories.push(
      '/opt/homebrew/opt/tomcat/libexec',
      '/opt/homebrew/opt/tomcat@10/libexec',
      '/opt/homebrew/opt/tomcat@9/libexec',
      '/usr/local/opt/tomcat/libexec',
      '/usr/local/opt/tomcat@10/libexec',
      '/Library/Tomcat',
      path.join(os.homedir(), 'Library/Tomcat'),
      '/opt/tomcat',
      '/usr/share/tomcat',
      '/usr/share/tomcat10'
    )
    for (const root of [path.join(os.homedir(), 'Applications'), '/Applications']) {
      for (const entry of await readDirectory(root)) {
        if (/^apache-tomcat-/i.test(entry)) {
          directories.push(path.join(root, entry))
        }
      }
    }
  }
  if (isWindows) {
    await windowsCandidates(kind, directories)
  }
  const candidates: Candidate[] = []
  for (const directory of directories) {
    const resolved = await resolveRealPath(directory)
    if (!resolved || !(await isRuntimeHome(kind, resolved))) {
      continue
    }
    const version = runtimeVersion(resolved)
    candidates.push({
      path: resolved,
      label: candidateLabel(version, 'system'),
      version,
      source: 'system'
    })
  }
  return candidates
}

function dedupe(candidates: Candidate[]): Candidate[] {
  const seen = new Set<string>()
  return candidates.filter((candidate) => {
    const key = isWindows ? candidate.path.toLowerCase() : candidate.path
    if (seen.has(key)) {
      return false
    }
    seen.add(key)
    return true
  })
}

function preferredIndex(kind: JavaRuntimeKind, candidates: Candidate[]): number {
  if (kind === 'jdk') {
    const sdkmanCurrent = candidates.findIndex((candidate) => candidate.sdkmanCurrent)
    if (sdkmanCurrent !== -1) {
      return sdkmanCurrent
    }
    const environment = candidates.findIndex((candidate) => candidate.source === 'environment')
    return environment === -1 ? 0 : environment
  }
  const modern = candidates.findIndex((candidate) => versionParts(candidate.version)[0] >= 10)
  if (modern !== -1) {
    return modern
  }
  const sdkmanCurrent = candidates.findIndex((candidate) => candidate.sdkmanCurrent)
  if (sdkmanCurrent !== -1) {
    return sdkmanCurrent
  }
  const environment = candidates.findIndex((candidate) => candidate.source === 'environment')
  return environment === -1 ? 0 : environment
}

async function discover(kind: JavaRuntimeKind): Promise<JavaRuntimeCandidate[]> {
  const scanned = [
    ...(await scanSdkman(kind)),
    ...(await (async () => {
      const environment = await environmentCandidate(kind)
      return environment ? [environment] : []
    })()),
    ...(await systemCandidates(kind))
  ]
  const candidates = dedupe(scanned).sort((left, right) =>
    compareVersions(left.version, right.version)
  )
  const preferred = preferredIndex(kind, candidates)
  return candidates.map((candidate, index) => ({
    path: candidate.path,
    label: candidate.label,
    version: candidate.version,
    source: candidate.source,
    preferred: index === preferred
  }))
}

export async function discoverJavaRuntimes(): Promise<JavaRuntimeCandidates> {
  const [jdks, tomcats] = await Promise.all([discover('jdk'), discover('tomcat')])
  return { jdks, tomcats }
}

export async function discoverJavaRuntimeDefaults(): Promise<{
  jdkHome: string
  tomcatHome: string
}> {
  const { jdks, tomcats } = await discoverJavaRuntimes()
  return {
    jdkHome: jdks.find((candidate) => candidate.preferred)?.path ?? '',
    tomcatHome: tomcats.find((candidate) => candidate.preferred)?.path ?? ''
  }
}
