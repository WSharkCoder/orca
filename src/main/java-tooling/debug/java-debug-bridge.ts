import { createHash } from 'node:crypto'
import { access, mkdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { runProcess } from '@orca/process-host'
import { getProfileUserDataPath } from '../../orca-profiles/profile-storage-paths'

async function isFile(candidate: string): Promise<boolean> {
  try {
    await access(candidate)
    return true
  } catch {
    return false
  }
}

async function bridgeSourcePath(): Promise<string> {
  const candidates = [
    process.env.ORCA_JAVA_DEBUG_BRIDGE_SOURCE,
    process.resourcesPath
      ? path.join(process.resourcesPath, 'java-tooling', 'JavaDebugBridge.java')
      : undefined,
    path.join(process.cwd(), 'resources', 'java-tooling', 'JavaDebugBridge.java')
  ].filter((candidate): candidate is string => Boolean(candidate))
  for (const candidate of candidates) {
    if (await isFile(candidate)) {
      return candidate
    }
  }
  throw new Error('Java debug bridge source is missing from this Orca build.')
}

export function javaExecutable(javaHome?: string): string {
  const home = javaHome?.trim() || process.env.JAVA_HOME?.trim()
  if (home) {
    return path.join(home, 'bin', process.platform === 'win32' ? 'java.exe' : 'java')
  }
  return process.platform === 'win32' ? 'java.exe' : 'java'
}

function javacExecutable(javaHome?: string): string {
  const home = javaHome?.trim() || process.env.JAVA_HOME?.trim()
  if (home) {
    return path.join(home, 'bin', process.platform === 'win32' ? 'javac.exe' : 'javac')
  }
  return process.platform === 'win32' ? 'javac.exe' : 'javac'
}

/** Compile once per bridge source revision; a JRE-only host reports a clear debug error. */
export async function ensureDebugBridgeClasses(javaHome?: string): Promise<string> {
  const source = await bridgeSourcePath()
  const content = await readFile(source)
  const jdk = createHash('sha1')
    .update(javaHome?.trim() || process.env.JAVA_HOME?.trim() || 'default')
    .digest('hex')
    .slice(0, 8)
  const revision = `${createHash('sha1').update(content).digest('hex').slice(0, 16)}-${jdk}`
  const output = path.join(getProfileUserDataPath(), 'java-tooling', 'debug-bridge', revision)
  if (await isFile(path.join(output, 'JavaDebugBridge.class'))) {
    return output
  }
  await mkdir(output, { recursive: true })
  const compiled = await runProcess(
    {
      program: javacExecutable(javaHome),
      args: ['-d', output, source],
      cwd: output,
      timeoutMs: 60_000,
      maxOutputBytes: 1024 * 1024
    },
    'tail'
  )
  if (compiled.code !== 0) {
    throw new Error(
      `Could not compile the Java debug bridge. Install a full JDK (javac). ${compiled.stderr.trim()}`
    )
  }
  return output
}
