import { useEffect } from 'react'
import type {
  JavaBreakpoint,
  JavaDebugCommand,
  JavaDebugLocation,
  JavaDebugVariable
} from '../../../../../shared/java-tooling/debug/java-debug-protocol'
import type { JavaDebugCommandResult } from '../../../../../shared/java-tooling/protocol/java-tooling-protocol'
import { useAppStore } from '@/store'
import { IDLE_DEBUG_VIEW, type JavaDebugView } from './java-debug-view'

export function useJavaDebugEvents({
  enabled,
  worktreeId,
  rootPath,
  command,
  focusLocation,
  loadFrames,
  setDebugLocation,
  setDebugVariables,
  mutedRef,
  tempBreakpointRef,
  setView
}: {
  enabled: boolean
  worktreeId: string | null
  rootPath: string
  command: (command: JavaDebugCommand) => Promise<JavaDebugCommandResult>
  focusLocation: (location: JavaDebugLocation) => void
  loadFrames: (threadId: number, frameIndex?: number) => Promise<void>
  setDebugLocation: (worktreeId: string, location: JavaDebugLocation | null) => void
  setDebugVariables: (worktreeId: string, variables: JavaDebugVariable[]) => void
  mutedRef: { current: boolean }
  tempBreakpointRef: { current: JavaBreakpoint | null }
  setView: (updater: (current: JavaDebugView) => JavaDebugView) => void
}): void {
  useEffect(() => {
    if (!enabled || !worktreeId || !rootPath) {
      return
    }
    const off = window.api.javaTooling.onDebugEvent((payload) => {
      if (payload.worktreeId !== worktreeId) {
        return
      }
      const event = payload.event
      if (event.type === 'ready') {
        setView((current) => ({ ...current, phase: 'running' }))
        setDebugLocation(worktreeId, null)
        setDebugVariables(worktreeId, [])
        void command({ type: 'setMuted', muted: mutedRef.current }).catch(() => {})
        return
      }
      if (event.type === 'disconnected') {
        tempBreakpointRef.current = null
        setView(() => IDLE_DEBUG_VIEW)
        setDebugLocation(worktreeId, null)
        setDebugVariables(worktreeId, [])
        return
      }
      if (tempBreakpointRef.current) {
        tempBreakpointRef.current = null
        void command({
          type: 'setBreakpoints',
          breakpoints: useAppStore.getState().javaBreakpointsByWorktree[worktreeId] ?? []
        }).catch(() => {})
      }
      setView((current) => ({ ...current, phase: 'paused', location: event.location }))
      setDebugLocation(worktreeId, event.location)
      focusLocation(event.location)
      void command({ type: 'threads' })
        .then((result) => {
          setView((current) => ({ ...current, threads: result.threads ?? [] }))
          return loadFrames(event.location.threadId)
        })
        .catch(() => {})
    })
    return off
  }, [
    command,
    enabled,
    focusLocation,
    loadFrames,
    mutedRef,
    rootPath,
    setDebugLocation,
    setDebugVariables,
    setView,
    tempBreakpointRef,
    worktreeId
  ])
}
