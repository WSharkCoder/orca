import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  JavaDebugFrame,
  JavaDebugLocation,
  JavaDebugThread,
  JavaDebugVariable,
  JavaStepKind
} from '../../../../../shared/java-tooling/debug/java-debug-protocol'
import { useAppStore } from '@/store'
import { openCodeLocation } from '../../editor/code-intelligence/navigation/open-code-location'

export type JavaDebugPhase = 'idle' | 'starting' | 'running' | 'paused'

export type JavaDebugView = {
  phase: JavaDebugPhase
  location: JavaDebugLocation | null
  threads: JavaDebugThread[]
  frames: JavaDebugFrame[]
  variables: JavaDebugVariable[]
  selectedThreadId: number | null
  selectedFrameIndex: number
}

const NO_BREAKPOINTS: [] = []
const IDLE_VIEW: JavaDebugView = {
  phase: 'idle',
  location: null,
  threads: [],
  frames: [],
  variables: [],
  selectedThreadId: null,
  selectedFrameIndex: 0
}

export type JavaDebugSessionState = {
  view: JavaDebugView
  start: () => void
  resume: () => Promise<void>
  step: (kind: JavaStepKind) => Promise<void>
  selectThread: (threadId: number) => Promise<void>
  selectFrame: (frameIndex: number) => Promise<void>
  reset: () => void
}

export function useJavaDebugSession(
  worktreeId: string | null,
  rootPath: string
): JavaDebugSessionState {
  const breakpoints = useAppStore(
    (state) => (worktreeId && state.javaBreakpointsByWorktree[worktreeId]) || NO_BREAKPOINTS
  )
  const [view, setView] = useState<JavaDebugView>(IDLE_VIEW)
  const viewRef = useRef<JavaDebugView>(IDLE_VIEW)

  useEffect(() => {
    viewRef.current = view
  }, [view])

  const command = useCallback(
    async (payload: Parameters<typeof window.api.javaTooling.debugCommand>[0]['command']) => {
      if (!worktreeId || !rootPath) {
        throw new Error('No active Java workspace.')
      }
      return window.api.javaTooling.debugCommand({ worktreeId, rootPath, command: payload })
    },
    [worktreeId, rootPath]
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
    },
    [command]
  )

  const focusLocation = useCallback(
    (location: JavaDebugLocation): void => {
      const breakpoint = breakpoints.find(
        (candidate) =>
          candidate.sourceName === location.sourceName && candidate.line === location.line
      )
      if (breakpoint) {
        openCodeLocation({
          filePath: breakpoint.filePath,
          range: {
            startLine: location.line,
            startColumn: 1,
            endLine: location.line,
            endColumn: 1
          }
        })
        return
      }
      if (!worktreeId || !rootPath) {
        return
      }
      void window.api.codeIntelligence
        .workspaceSymbols({ worktreeId, rootPath, query: location.className, limit: 20 })
        .then((result) => {
          if (result.type !== 'workspaceSymbols') {
            return
          }
          const match = result.result.find(
            (symbol) => symbol.fqn === location.className || symbol.name === location.className
          )
          if (match?.filePath) {
            openCodeLocation({
              filePath: match.filePath,
              range: {
                startLine: location.line,
                startColumn: 1,
                endLine: location.line,
                endColumn: 1
              }
            })
          }
        })
        .catch(() => {})
    },
    [breakpoints, rootPath, worktreeId]
  )

  useEffect(() => {
    if (!worktreeId || !rootPath) {
      return
    }
    const off = window.api.javaTooling.onDebugEvent((payload) => {
      if (payload.worktreeId !== worktreeId) {
        return
      }
      const event = payload.event
      if (event.type === 'ready') {
        setView((current) => ({ ...current, phase: 'running' }))
        return
      }
      if (event.type === 'disconnected') {
        setView(IDLE_VIEW)
        return
      }
      setView((current) => ({ ...current, phase: 'paused', location: event.location }))
      focusLocation(event.location)
      void command({ type: 'threads' })
        .then((result) => {
          setView((current) => ({ ...current, threads: result.threads ?? [] }))
          return loadFrames(event.location.threadId)
        })
        .catch(() => {})
    })
    return off
  }, [command, focusLocation, loadFrames, rootPath, worktreeId])

  useEffect(() => {
    if (!worktreeId || view.phase === 'idle') {
      return
    }
    void command({ type: 'setBreakpoints', breakpoints }).catch(() => {})
  }, [breakpoints, command, view.phase, worktreeId])

  const resume = async (): Promise<void> => {
    await command({ type: 'resume' })
    setView((current) => ({ ...current, phase: 'running', location: null }))
  }

  const step = async (kind: JavaStepKind): Promise<void> => {
    const threadId = viewRef.current.selectedThreadId
    if (!threadId) {
      return
    }
    await command({ type: 'step', kind, threadId })
    setView((current) => ({ ...current, phase: 'running', location: null }))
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
    start: () => setView({ ...IDLE_VIEW, phase: 'starting' }),
    resume,
    step,
    selectThread,
    selectFrame,
    reset: () => setView(IDLE_VIEW)
  }
}
