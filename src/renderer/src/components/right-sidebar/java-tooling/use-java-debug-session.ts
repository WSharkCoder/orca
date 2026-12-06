import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  JavaBreakpoint,
  JavaDebugLocation,
  JavaStepKind
} from '../../../../../shared/java-tooling/debug/java-debug-protocol'
import { useAppStore } from '@/store'
import { IDLE_DEBUG_VIEW, type JavaDebugView } from './java-debug-view'
import { focusJavaDebugLocation } from './java-debug-location-focus'
import { resumeJavaDebugToCursor } from './java-debug-run-to-cursor'
import { useJavaDebugEvents } from './use-java-debug-events'

const NO_BREAKPOINTS: [] = []

export type JavaDebugSessionState = {
  view: JavaDebugView
  muted: boolean
  start: () => void
  resume: () => Promise<void>
  pause: () => Promise<void>
  step: (kind: JavaStepKind) => Promise<void>
  runToCursor: () => Promise<boolean>
  showExecutionPoint: () => void
  setMuted: (muted: boolean) => Promise<void>
  dropFrame: () => Promise<void>
  evaluate: (expression: string) => Promise<{ value: string; typeName: string }>
  reloadClasses: () => Promise<{ changed: number; redefined: number; failed: number }>
  selectThread: (threadId: number) => Promise<void>
  selectFrame: (frameIndex: number) => Promise<void>
  reset: () => void
}

export function useJavaDebugSession(
  worktreeId: string | null,
  rootPath: string,
  enabled = true
): JavaDebugSessionState {
  const breakpoints = useAppStore(
    (state) => (worktreeId && state.javaBreakpointsByWorktree[worktreeId]) || NO_BREAKPOINTS
  )
  const muted = useAppStore(
    (state) => (worktreeId && state.javaDebugMutedByWorktree[worktreeId]) || false
  )
  const setDebugLocation = useAppStore((state) => state.setJavaDebugLocation)
  const setDebugVariables = useAppStore((state) => state.setJavaDebugVariables)
  const setDebugMuted = useAppStore((state) => state.setJavaDebugMuted)
  const [view, setView] = useState<JavaDebugView>(IDLE_DEBUG_VIEW)
  const viewRef = useRef<JavaDebugView>(IDLE_DEBUG_VIEW)
  const mutedRef = useRef(muted)
  const tempBreakpointRef = useRef<JavaBreakpoint | null>(null)

  useEffect(() => {
    mutedRef.current = muted
  }, [muted])

  useEffect(() => {
    viewRef.current = view
  }, [view])

  const command = useCallback(
    async (payload: Parameters<typeof window.api.javaTooling.debugCommand>[0]['command']) => {
      if (!enabled || !worktreeId || !rootPath) {
        throw new Error('No active Java workspace.')
      }
      return window.api.javaTooling.debugCommand({ worktreeId, rootPath, command: payload })
    },
    [enabled, worktreeId, rootPath]
  )

  const loadFrames = useCallback(
    async (threadId: number, frameIndex = 0): Promise<void> => {
      const frames = (await command({ type: 'frames', threadId })).frames ?? []
      const selected = frames[frameIndex] ?? frames[0]
      const variables = selected
        ? ((await command({ type: 'variables', threadId, frameIndex: selected.index })).variables ??
          [])
        : []
      setView((current) => ({
        ...current,
        frames,
        selectedThreadId: threadId,
        selectedFrameIndex: selected?.index ?? 0,
        variables
      }))
      if (worktreeId) {
        setDebugVariables(worktreeId, variables)
      }
    },
    [command, setDebugVariables, worktreeId]
  )

  const focusLocation = useCallback(
    (location: JavaDebugLocation): void => {
      focusJavaDebugLocation(location, breakpoints, worktreeId, rootPath)
    },
    [breakpoints, rootPath, worktreeId]
  )

  useJavaDebugEvents({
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
  })

  useEffect(() => {
    if (!enabled || !worktreeId || view.phase === 'idle' || view.phase === 'starting') {
      return
    }
    void command({ type: 'setBreakpoints', breakpoints }).catch(() => {})
  }, [breakpoints, command, enabled, view.phase, worktreeId])

  useEffect(() => {
    if (!enabled || worktreeId == null || view.phase === 'idle' || view.phase === 'starting') {
      return
    }
    void command({ type: 'setMuted', muted }).catch(() => {})
  }, [command, enabled, muted, view.phase, worktreeId])

  const resume = async (): Promise<void> => {
    if (!enabled) {
      return
    }
    await command({ type: 'resume' })
    if (worktreeId) {
      setDebugLocation(worktreeId, null)
      setDebugVariables(worktreeId, [])
    }
    setView((current) => ({ ...current, phase: 'running', location: null }))
  }

  const step = async (kind: JavaStepKind): Promise<void> => {
    if (!enabled) {
      return
    }
    const threadId = viewRef.current.selectedThreadId
    if (!threadId) {
      return
    }
    await command({ type: 'step', kind, threadId })
    if (worktreeId) {
      setDebugLocation(worktreeId, null)
      setDebugVariables(worktreeId, [])
    }
    setView((current) => ({ ...current, phase: 'running', location: null }))
  }

  const pause = async (): Promise<void> => {
    if (!enabled || viewRef.current.phase !== 'running') {
      return
    }
    await command({ type: 'pause' })
  }

  const setMuted = async (value: boolean): Promise<void> => {
    if (worktreeId) {
      setDebugMuted(worktreeId, value)
    }
    if (viewRef.current.phase !== 'idle' && viewRef.current.phase !== 'starting') {
      await command({ type: 'setMuted', muted: value })
    }
  }

  const runToCursor = async (): Promise<boolean> => {
    if (!enabled || !worktreeId || viewRef.current.phase !== 'paused') {
      return false
    }
    return resumeJavaDebugToCursor({
      command,
      breakpoints,
      worktreeId,
      tempBreakpointRef,
      setDebugLocation,
      setDebugVariables,
      setView
    })
  }

  const dropFrame = async (): Promise<void> => {
    const current = viewRef.current
    if (
      current.phase !== 'paused' ||
      !current.selectedThreadId ||
      current.selectedFrameIndex <= 0
    ) {
      return
    }
    await command({
      type: 'dropFrame',
      threadId: current.selectedThreadId,
      frameIndex: current.selectedFrameIndex
    })
  }

  const evaluate = async (expression: string): Promise<{ value: string; typeName: string }> => {
    const current = viewRef.current
    if (current.phase !== 'paused' || !current.selectedThreadId) {
      throw new Error('Select a suspended frame before evaluating.')
    }
    const result = await command({
      type: 'evaluate',
      threadId: current.selectedThreadId,
      frameIndex: current.selectedFrameIndex,
      expression
    })
    return result.evaluated ?? { value: '', typeName: '' }
  }

  const reloadClasses = async (): Promise<{
    changed: number
    redefined: number
    failed: number
  }> => {
    const result = await command({ type: 'reloadClasses' })
    return {
      changed: result.classesChanged ?? 0,
      redefined: result.redefined ?? 0,
      failed: result.redefinedFailed ?? 0
    }
  }

  const selectThread = async (threadId: number): Promise<void> => {
    await loadFrames(threadId)
  }

  const selectFrame = async (frameIndex: number): Promise<void> => {
    const threadId = viewRef.current.selectedThreadId
    if (!threadId) {
      return
    }
    await loadFrames(threadId, frameIndex)
  }

  return {
    view,
    muted,
    start: () => {
      if (enabled) {
        if (worktreeId) {
          setDebugLocation(worktreeId, null)
          setDebugVariables(worktreeId, [])
        }
        setView({ ...IDLE_DEBUG_VIEW, phase: 'starting' })
      }
    },
    resume,
    pause,
    step,
    runToCursor,
    showExecutionPoint: () => {
      const location = viewRef.current.location
      if (location) {
        focusLocation(location)
      }
    },
    setMuted,
    dropFrame,
    evaluate,
    reloadClasses,
    selectThread,
    selectFrame,
    reset: () => {
      tempBreakpointRef.current = null
      if (worktreeId) {
        setDebugLocation(worktreeId, null)
        setDebugVariables(worktreeId, [])
      }
      setView(IDLE_DEBUG_VIEW)
    }
  }
}
