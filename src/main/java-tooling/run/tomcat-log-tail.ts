import path from 'node:path'
import { readFile, readdir, stat } from 'node:fs/promises'
import type { JavaRunLogSource } from '../../../shared/java-tooling/run/java-run-configuration'

type TomcatLogSource = Extract<JavaRunLogSource, 'catalina' | 'localhost'>

export type TomcatLogTail = {
  read: () => Promise<void>
}

/** Streams new Tomcat log-file content without a polling timer; console output drives reads. */
export function createTomcatLogTail(
  logsDir: string,
  emit: (text: string, source: TomcatLogSource) => void
): TomcatLogTail {
  const files: { catalina?: string; localhost?: string } = {}
  const offsets = { catalina: 0, localhost: 0 }
  let lastRead = 0
  let reading = false

  const findFile = async (source: TomcatLogSource): Promise<string | null> => {
    const cached = files[source]
    if (cached) {
      return cached
    }
    const names = await readdir(logsDir).catch((): string[] => [])
    let newest: string | null = null
    let newestMtime = 0
    for (const name of names) {
      if (!name.startsWith(`${source}.`) || !name.endsWith('.log')) {
        continue
      }
      const candidate = path.join(logsDir, name)
      const info = await stat(candidate).catch(() => null)
      if (info && info.mtimeMs > newestMtime) {
        newest = candidate
        newestMtime = info.mtimeMs
      }
    }
    files[source] = newest ?? undefined
    return newest
  }

  const read = async (): Promise<void> => {
    if (reading) {
      return
    }
    const now = Date.now()
    if (now - lastRead < 200) {
      return
    }
    lastRead = now
    reading = true
    try {
      for (const source of ['catalina', 'localhost'] as const) {
        const filePath = await findFile(source)
        if (!filePath) {
          continue
        }
        const text = await readFile(filePath, 'utf8').catch(() => '')
        if (text.length < offsets[source]) {
          offsets[source] = 0
        }
        const delta = text.slice(offsets[source])
        offsets[source] = text.length
        if (delta) {
          emit(delta, source)
        }
      }
    } finally {
      reading = false
    }
  }

  return { read }
}
