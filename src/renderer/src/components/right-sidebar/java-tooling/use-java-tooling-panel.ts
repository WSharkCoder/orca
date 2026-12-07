import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import type { MavenProjectModel } from '../../../../../shared/java-tooling/maven/maven-project-model'
import type {
  JavaRunConfiguration,
  JavaRunLogSource,
  JavaRunMode,
  JavaRunStatus
} from '../../../../../shared/java-tooling/run/java-run-configuration'
import { useTranslate } from '@/i18n/use-translate'
import { useAppStore } from '@/store'
import type { JavaRunLogs } from '@/store/slices/java-tooling/java-tooling-state'
import { useJavaDebugSession, type JavaDebugSessionState } from './use-java-debug-session'

export type JavaToolingPanelState = {
  worktreeId: string | null
  rootPath: string
  model: MavenProjectModel | undefined
  config: JavaRunConfiguration | null
  status: JavaRunStatus
  log: string
  logs: JavaRunLogs
  environment: Record<string, string>
  busy: boolean
  mavenGoal: string | null
  resolveMaven: () => Promise<void>
  runMavenGoal: (goal: string) => Promise<void>
  saveConfig: (config: JavaRunConfiguration) => Promise<JavaRunConfiguration | null>
  start: (mode: JavaRunMode, config: JavaRunConfiguration) => Promise<void>
  stop: () => Promise<void>
  clearLog: (source?: JavaRunLogSource) => void
  debug: JavaDebugSessionState
}

const IDLE_STATUS: JavaRunStatus = { state: 'idle', mode: null }
const EMPTY_LOGS: JavaRunLogs = { server: '', catalina: '', localhost: '', maven: '' }

function errorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  return message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '')
}

export function useJavaToolingPanel(
  worktreeId: string | null,
  rootPath: string,
  enabled = true,
  onMavenGoalStart?: () => void
): JavaToolingPanelState {
  const model = useAppStore((state) =>
    worktreeId ? state.javaMavenModelByWorktree[worktreeId] : undefined
  )
  const config = useAppStore((state) =>
    worktreeId ? (state.javaRunConfigByWorktree[worktreeId] ?? null) : null
  )
  const status = useAppStore((state) =>
    worktreeId ? (state.javaRunStatusByWorktree[worktreeId] ?? IDLE_STATUS) : IDLE_STATUS
  )
  const logs = useAppStore(
    (state) => (worktreeId ? state.javaRunLogByWorktree[worktreeId] : EMPTY_LOGS) ?? EMPTY_LOGS
  )
  const log = logs.server
  const setModel = useAppStore((state) => state.setJavaMavenModel)
  const setConfig = useAppStore((state) => state.setJavaRunConfig)
  const setStatus = useAppStore((state) => state.setJavaRunStatus)
  const appendLog = useAppStore((state) => state.appendJavaRunLog)
  const clearLogInStore = useAppStore((state) => state.clearJavaRunLog)
  const clearLogSourceInStore = useAppStore((state) => state.clearJavaRunLogSource)
  const [busy, setBusy] = useState(false)
  const [mavenGoal, setMavenGoal] = useState<string | null>(null)
  const [environment, setEnvironment] = useState<Record<string, string>>({})
  const t = useTranslate()
  const indexedSources = useRef<string | null>(null)
  const debug = useJavaDebugSession(worktreeId, rootPath, enabled)

  useEffect(() => {
    if (!enabled || !worktreeId || !rootPath) {
      return
    }
    let cancelled = false
    void window.api.javaTooling
      .getRunConfiguration({ worktreeId, rootPath })
      .then((loaded) => {
        if (!cancelled) {
          setConfig(worktreeId, loaded)
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [enabled, worktreeId, rootPath, setConfig])

  useEffect(() => {
    if (!enabled || !worktreeId || !rootPath) {
      return
    }
    const offLog = window.api.javaTooling.onRunLog((event) => {
      if (event.worktreeId === worktreeId) {
        appendLog(worktreeId, event.source ?? 'server', event.text)
      }
    })
    const offStatus = window.api.javaTooling.onRunStatus((event) => {
      if (event.worktreeId === worktreeId) {
        setStatus(worktreeId, event.status)
      }
    })
    return () => {
      offLog()
      offStatus()
    }
  }, [enabled, worktreeId, appendLog, rootPath, setStatus])

  useEffect(() => {
    if (!enabled || !worktreeId || !rootPath) {
      return
    }
    let cancelled = false
    void window.api.javaTooling
      .getEnvironment({ worktreeId, rootPath })
      .then((next) => {
        if (!cancelled) {
          setEnvironment(next)
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [enabled, rootPath, status.state, worktreeId])

  const resolveMaven = (): Promise<void> => {
    if (!enabled || !worktreeId || !rootPath) {
      return Promise.resolve()
    }
    setBusy(true)
    return window.api.javaTooling
      .resolveMaven({ worktreeId, rootPath })
      .then(async (resolved) => {
        setModel(worktreeId, resolved)
        if (resolved.status === 'failed') {
          toast.error(
            resolved.error ?? t('javaTooling.maven.resolveFailed', 'Maven resolution failed.')
          )
        }
        const loaded = await window.api.javaTooling.getRunConfiguration({ worktreeId, rootPath })
        setConfig(worktreeId, loaded)
      })
      .catch((error: unknown) => {
        toast.error(error instanceof Error ? error.message : String(error))
      })
      .finally(() => setBusy(false))
  }

  useEffect(() => {
    const files = model?.dependencySourceFiles
    if (!enabled || !worktreeId || !rootPath || !files || files.length === 0) {
      return
    }
    const signature = `${model.resolvedAt ?? 0}:${files.length}`
    if (indexedSources.current === signature) {
      return
    }
    indexedSources.current = signature
    void window.api.codeIntelligence.indexExternal({ worktreeId, rootPath, files }).catch(() => {
      indexedSources.current = null
    })
  }, [enabled, model?.dependencySourceFiles, model?.resolvedAt, rootPath, worktreeId])

  useEffect(() => {
    if (!enabled || !worktreeId || !rootPath || model) {
      return
    }
    setBusy(true)
    void window.api.javaTooling
      .mavenModel({ worktreeId, rootPath })
      .then((existing) => {
        if (existing) {
          setModel(worktreeId, existing)
          return
        }
        return window.api.javaTooling.resolveMaven({ worktreeId, rootPath }).then((resolved) => {
          setModel(worktreeId, resolved)
        })
      })
      .catch(() => {})
      .finally(() => setBusy(false))
  }, [enabled, worktreeId, rootPath, model, setModel])

  const runMavenGoal = async (goal: string): Promise<void> => {
    if (!enabled || !worktreeId || !rootPath || mavenGoal) {
      return
    }
    onMavenGoalStart?.()
    setMavenGoal(goal)
    appendLog(worktreeId, 'maven', `\n$ mvn ${goal}\n`)
    try {
      const result = await window.api.javaTooling.runMavenGoal({ worktreeId, rootPath, goal })
      if (result.code === 0) {
        toast.success(t('javaTooling.maven.goalFinished', 'Maven {{goal}} finished', { goal }))
      } else {
        toast.error(t('javaTooling.maven.goalFailed', 'Maven {{goal}} failed', { goal }))
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      appendLog(worktreeId, 'maven', `\n${message}\n`)
      toast.error(message)
    }
    setMavenGoal(null)
  }

  const saveConfig = async (next: JavaRunConfiguration): Promise<JavaRunConfiguration | null> => {
    if (!enabled || !worktreeId || !rootPath) {
      return null
    }
    try {
      const saved = await window.api.javaTooling.saveRunConfiguration({
        worktreeId,
        rootPath,
        config: next
      })
      setConfig(worktreeId, saved)
      return saved
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error))
      return null
    }
  }

  const start = async (mode: JavaRunMode, next: JavaRunConfiguration): Promise<void> => {
    if (!enabled || !worktreeId || !rootPath) {
      return
    }
    const saved = await saveConfig(next)
    if (!saved) {
      return
    }
    clearLogInStore(worktreeId)
    setBusy(true)
    if (mode === 'debug') {
      debug.start()
    }
    await window.api.javaTooling
      .startRun({
        worktreeId,
        rootPath,
        mode,
        config: saved,
        breakpoints: useAppStore.getState().javaBreakpointsByWorktree[worktreeId] ?? []
      })
      .then((started) => setStatus(worktreeId, started))
      .catch((error: unknown) => {
        debug.reset()
        toast.error(errorMessage(error))
      })
      .finally(() => setBusy(false))
  }

  const stop = async (): Promise<void> => {
    if (!enabled || !worktreeId || !rootPath) {
      return
    }
    try {
      setStatus(worktreeId, await window.api.javaTooling.stopRun({ worktreeId, rootPath }))
      debug.reset()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error))
    }
  }

  const clearLog = (source?: JavaRunLogSource): void => {
    if (!worktreeId) {
      return
    }
    if (source) {
      clearLogSourceInStore(worktreeId, source)
    } else {
      clearLogInStore(worktreeId)
    }
  }

  return {
    worktreeId,
    rootPath,
    model,
    config,
    status,
    log,
    logs,
    environment,
    busy,
    mavenGoal,
    resolveMaven,
    runMavenGoal,
    saveConfig,
    start,
    stop,
    clearLog,
    debug
  }
}
