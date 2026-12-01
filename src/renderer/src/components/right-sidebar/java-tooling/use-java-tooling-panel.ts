import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import type { MavenProjectModel } from '../../../../../shared/java-tooling/maven/maven-project-model'
import type {
  JavaRunConfiguration,
  JavaRunMode,
  JavaRunStatus
} from '../../../../../shared/java-tooling/run/java-run-configuration'
import { translate } from '@/i18n/i18n'
import { useAppStore } from '@/store'
import { useJavaDebugSession, type JavaDebugSessionState } from './use-java-debug-session'

export type JavaToolingPanelState = {
  model: MavenProjectModel | undefined
  config: JavaRunConfiguration | null
  status: JavaRunStatus
  log: string
  busy: boolean
  resolveMaven: () => Promise<void>
  saveConfig: (config: JavaRunConfiguration) => Promise<JavaRunConfiguration | null>
  start: (mode: JavaRunMode, config: JavaRunConfiguration) => Promise<void>
  stop: () => Promise<void>
  clearLog: () => void
  debug: JavaDebugSessionState
}

const IDLE_STATUS: JavaRunStatus = { state: 'idle', mode: null }

export function useJavaToolingPanel(
  worktreeId: string | null,
  rootPath: string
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
  const log = useAppStore(
    (state) => (worktreeId ? state.javaRunLogByWorktree[worktreeId] : '') ?? ''
  )
  const setModel = useAppStore((state) => state.setJavaMavenModel)
  const setConfig = useAppStore((state) => state.setJavaRunConfig)
  const setStatus = useAppStore((state) => state.setJavaRunStatus)
  const appendLog = useAppStore((state) => state.appendJavaRunLog)
  const clearLogInStore = useAppStore((state) => state.clearJavaRunLog)
  const [busy, setBusy] = useState(false)
  const debug = useJavaDebugSession(worktreeId, rootPath)

  useEffect(() => {
    if (!worktreeId || !rootPath) {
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
  }, [worktreeId, rootPath, setConfig])

  useEffect(() => {
    if (!worktreeId || !rootPath) {
      return
    }
    const offLog = window.api.javaTooling.onRunLog((event) => {
      if (event.worktreeId === worktreeId) {
        appendLog(worktreeId, event.text)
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
  }, [worktreeId, appendLog, rootPath, setStatus])

  const resolveMaven = async (): Promise<void> => {
    if (!worktreeId || !rootPath) {
      return
    }
    setBusy(true)
    try {
      const resolved = await window.api.javaTooling.resolveMaven({ worktreeId, rootPath })
      setModel(worktreeId, resolved)
      if (resolved.status === 'failed') {
        toast.error(
          resolved.error ?? translate('javaTooling.maven.resolveFailed', 'Maven resolution failed.')
        )
      }
      const loaded = await window.api.javaTooling.getRunConfiguration({ worktreeId, rootPath })
      setConfig(worktreeId, loaded)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (!worktreeId || !rootPath || model) {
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
  }, [worktreeId, rootPath, model, setModel])

  const saveConfig = async (next: JavaRunConfiguration): Promise<JavaRunConfiguration | null> => {
    if (!worktreeId || !rootPath) {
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
    if (!worktreeId || !rootPath) {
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
    try {
      const started = await window.api.javaTooling.startRun({
        worktreeId,
        rootPath,
        mode,
        config: saved,
        breakpoints: useAppStore.getState().javaBreakpointsByWorktree[worktreeId] ?? []
      })
      setStatus(worktreeId, started)
    } catch (error) {
      debug.reset()
      toast.error(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  const stop = async (): Promise<void> => {
    if (!worktreeId || !rootPath) {
      return
    }
    try {
      setStatus(worktreeId, await window.api.javaTooling.stopRun({ worktreeId, rootPath }))
      debug.reset()
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error))
    }
  }

  const clearLog = (): void => {
    if (worktreeId) {
      clearLogInStore(worktreeId)
    }
  }

  return {
    model,
    config,
    status,
    log,
    busy,
    resolveMaven,
    saveConfig,
    start,
    stop,
    clearLog,
    debug
  }
}
