import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { getProfileUserDataPath } from '../../orca-profiles/profile-storage-paths'
import type { JavaMavenSettings } from '../../../shared/java-tooling/maven/maven-settings'

type StoredSettings = Record<string, JavaMavenSettings>

function settingsPath(): string {
  return path.join(getProfileUserDataPath(), 'java-tooling', 'maven-settings.json')
}

function normalize(worktreeId: string, input: JavaMavenSettings): JavaMavenSettings {
  return {
    worktreeId,
    mavenHome: input.mavenHome?.trim() ?? '',
    userSettingsPath: input.userSettingsPath?.trim() ?? '',
    localRepository: input.localRepository?.trim() ?? '',
    offline: input.offline === true
  }
}

async function readAll(): Promise<StoredSettings> {
  try {
    const content = await readFile(settingsPath(), 'utf8')
    const parsed: unknown = JSON.parse(content)
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: entries are normalized on read.
    return parsed && typeof parsed === 'object' ? (parsed as StoredSettings) : {}
  } catch {
    return {}
  }
}

export class JavaMavenSettingsStore {
  async get(worktreeId: string): Promise<JavaMavenSettings> {
    const stored = (await readAll())[worktreeId]
    return stored
      ? normalize(worktreeId, stored)
      : normalize(worktreeId, {
          worktreeId,
          mavenHome: '',
          userSettingsPath: '',
          localRepository: '',
          offline: false
        })
  }

  async save(worktreeId: string, input: JavaMavenSettings): Promise<JavaMavenSettings> {
    const settings = normalize(worktreeId, input)
    const all = await readAll()
    all[worktreeId] = settings
    const file = settingsPath()
    await mkdir(path.dirname(file), { recursive: true })
    const temporary = `${file}.tmp`
    await writeFile(temporary, `${JSON.stringify(all, null, 2)}\n`, 'utf8')
    await rename(temporary, file)
    return settings
  }
}
