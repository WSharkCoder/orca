import { createHash } from 'node:crypto'
import { access, cp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { getProfileUserDataPath } from '../../orca-profiles/profile-storage-paths'
import type { MavenProjectModel } from '../../../shared/java-tooling/maven/maven-project-model'
import type { JavaRunConfiguration } from '../../../shared/java-tooling/run/java-run-configuration'

async function exists(candidate: string): Promise<boolean> {
  try {
    await access(candidate)
    return true
  } catch {
    return false
  }
}

export function resolveTomcatHome(config: JavaRunConfiguration): string {
  const home = config.tomcatHome.trim() || process.env.CATALINA_HOME?.trim() || ''
  if (!home) {
    throw new Error('Set the Tomcat home directory (or CATALINA_HOME) before running.')
  }
  return path.resolve(home)
}

export async function assertTomcatHome(home: string): Promise<void> {
  const script = path.join(
    home,
    'bin',
    process.platform === 'win32' ? 'catalina.bat' : 'catalina.sh'
  )
  if (!(await exists(script))) {
    throw new Error(`Tomcat not found at ${home} (missing bin/catalina script).`)
  }
}

export async function findWarArtifact(model: MavenProjectModel): Promise<string> {
  const wars: { filePath: string; mtimeMs: number }[] = []
  for (const module of model.modules) {
    if (module.packaging !== 'war') {
      continue
    }
    const target = path.join(path.dirname(module.pomPath), 'target')
    try {
      for (const entry of await readdir(target)) {
        if (!entry.endsWith('.war')) {
          continue
        }
        const filePath = path.join(target, entry)
        wars.push({ filePath, mtimeMs: (await stat(filePath)).mtimeMs })
      }
    } catch {
      // A module not packaged yet simply has no WAR.
    }
  }
  wars.sort((left, right) => right.mtimeMs - left.mtimeMs)
  const war = wars[0]
  if (!war) {
    throw new Error(
      'No WAR artifact found. Set the module packaging to war and build it with Maven.'
    )
  }
  return war.filePath
}

export function tomcatBaseDirectory(worktreeId: string, contextPath: string): string {
  const hash = createHash('sha1').update(worktreeId).digest('hex').slice(0, 12)
  const context = contextPath === '/' ? 'ROOT' : contextPath.replace(/^\/+/, '').replace(/\//g, '-')
  return path.join(getProfileUserDataPath(), 'java-tooling', 'tomcat', hash, context)
}

export type PreparedTomcatBase = {
  home: string
  base: string
  warPath: string
  context: string
}

export async function prepareTomcatBase(
  worktreeId: string,
  config: JavaRunConfiguration,
  model: MavenProjectModel
): Promise<PreparedTomcatBase> {
  const home = resolveTomcatHome(config)
  await assertTomcatHome(home)
  const warPath = await findWarArtifact(model)
  const base = tomcatBaseDirectory(worktreeId, config.contextPath)
  await rm(base, { recursive: true, force: true })
  await mkdir(path.join(base, 'webapps'), { recursive: true })
  await mkdir(path.join(base, 'logs'), { recursive: true })
  await mkdir(path.join(base, 'temp'), { recursive: true })
  await mkdir(path.join(base, 'work'), { recursive: true })
  await cp(path.join(home, 'conf'), path.join(base, 'conf'), { recursive: true })
  const serverXml = path.join(base, 'conf', 'server.xml')
  const server = await readFile(serverXml, 'utf8')
  await writeFile(
    serverXml,
    server
      // Why: a generated base must not fight another Tomcat for the default HTTP or shutdown ports.
      .replace('port="8005"', 'port="-1"')
      .replace('port="8080"', `port="${config.httpPort}"`),
    'utf8'
  )
  const context =
    config.contextPath === '/' ? 'ROOT' : config.contextPath.replace(/^\/+/, '').replace(/\//g, '#')
  await cp(warPath, path.join(base, 'webapps', `${context}.war`))
  return { home, base, warPath, context }
}
