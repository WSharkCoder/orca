import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useAppStore } from '@/store'
import { useJavaToolingPanel, type JavaToolingPanelState } from './use-java-tooling-panel'

const JAVA_LANGUAGES = new Set(['java', 'kotlin', 'groovy'])

export type JavaDebugViewTab =
  | 'threads'
  | 'maven'
  | 'server'
  | 'catalina'
  | 'localhost'
  | 'environment'

export type JavaToolingContextValue = JavaToolingPanelState & {
  enabled: boolean
  configDialogOpen: boolean
  setConfigDialogOpen: (open: boolean) => void
  openConfigDialog: () => void
  debugPanelOpen: boolean
  setDebugPanelOpen: (open: boolean) => void
  debugView: JavaDebugViewTab
  setDebugView: (view: JavaDebugViewTab) => void
  debugEvaluateOpen: boolean
  setDebugEvaluateOpen: (open: boolean) => void
  debugBreakpointsOpen: boolean
  setDebugBreakpointsOpen: (open: boolean) => void
}

const JavaToolingContext = createContext<JavaToolingContextValue | null>(null)

export function useJavaTooling(): JavaToolingContextValue {
  const value = useContext(JavaToolingContext)
  if (!value) {
    throw new Error('useJavaTooling must be used inside JavaToolingProvider')
  }
  return value
}

export function JavaToolingProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const activeWorktreeId = useAppStore((state) => state.activeWorktreeId)
  const rootPath = useAppStore((state) => {
    const worktreeId = state.activeWorktreeId
    return worktreeId ? (state.getKnownWorktreeById(worktreeId)?.path ?? '') : ''
  })
  const activeLanguage = useAppStore((state) => {
    const worktreeId = state.activeWorktreeId
    if (!worktreeId) {
      return null
    }
    const fileId = state.activeFileIdByWorktree[worktreeId]
    if (!fileId) {
      return null
    }
    return state.openFiles.find((file) => file.id === fileId)?.language ?? null
  })
  const rightSidebarOpen = useAppStore((state) => state.rightSidebarOpen)
  const rightSidebarTab = useAppStore((state) => state.rightSidebarTab)
  const javaFileActive = activeLanguage !== null && JAVA_LANGUAGES.has(activeLanguage)
  const javaTabOpen = rightSidebarOpen && rightSidebarTab === 'java'
  // Resolving Maven is expensive, so a worktree joins the session on first Java use and stays enabled.
  const [activatedWorktrees, setActivatedWorktrees] = useState<Record<string, true>>({})
  const enabled = Boolean(activeWorktreeId && activatedWorktrees[activeWorktreeId])
  const [configDialogOpen, setConfigDialogOpen] = useState(false)
  const [debugPanelOpen, setDebugPanelOpen] = useState(false)
  const [debugView, setDebugView] = useState<JavaDebugViewTab>('threads')
  const panel = useJavaToolingPanel(activeWorktreeId, rootPath, enabled, () => {
    setDebugPanelOpen(true)
    setDebugView('maven')
  })
  const [debugEvaluateOpen, setDebugEvaluateOpen] = useState(false)
  const [debugBreakpointsOpen, setDebugBreakpointsOpen] = useState(false)

  useEffect(() => {
    if (!activeWorktreeId || (!javaFileActive && !javaTabOpen)) {
      return
    }
    setActivatedWorktrees((current) =>
      current[activeWorktreeId] ? current : { ...current, [activeWorktreeId]: true }
    )
  }, [activeWorktreeId, javaFileActive, javaTabOpen])

  useEffect(() => {
    if (panel.status.mode === 'debug' && panel.status.state !== 'idle') {
      setDebugPanelOpen(true)
    }
  }, [panel.status.mode, panel.status.state])

  useEffect(() => {
    if (panel.debug.view.phase === 'paused') {
      setDebugPanelOpen(true)
    }
  }, [panel.debug.view.phase])

  useEffect(() => {
    if (!enabled || !javaFileActive || configDialogOpen) {
      return
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.repeat) {
        return
      }
      const target = event.target
      if (target instanceof HTMLElement) {
        const editable = target.closest('input, textarea, [contenteditable="true"]')
        if (editable && !target.closest('.monaco-editor')) {
          return
        }
      }
      const paused = panel.debug.view.phase === 'paused'
      const running =
        panel.status.state === 'building' ||
        panel.status.state === 'starting' ||
        panel.status.state === 'running'
      const start = (mode: 'run' | 'debug'): void => {
        if (panel.config) {
          void panel.start(mode, panel.config)
        } else {
          setConfigDialogOpen(true)
        }
      }
      if (event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
        if (event.key.toLowerCase() === 'r' && !running && !panel.busy) {
          event.preventDefault()
          start('run')
          return
        }
        if (event.key.toLowerCase() === 'd' && !running && !panel.busy) {
          event.preventDefault()
          start('debug')
          return
        }
      }
      if (
        event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.shiftKey &&
        event.key === 'F2'
      ) {
        if (running || paused) {
          event.preventDefault()
          void panel.stop()
        }
        return
      }
      if (
        event.key === 'F9' &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !event.shiftKey &&
        paused
      ) {
        event.preventDefault()
        void panel.debug.resume()
        return
      }
      if (
        event.altKey &&
        event.metaKey &&
        !event.ctrlKey &&
        !event.shiftKey &&
        event.key.toLowerCase() === 'r'
      ) {
        if (paused) {
          event.preventDefault()
          void panel.debug.resume()
        }
        return
      }
      if (
        event.metaKey &&
        event.shiftKey &&
        !event.ctrlKey &&
        !event.altKey &&
        event.key === 'F8'
      ) {
        event.preventDefault()
        setDebugBreakpointsOpen(true)
        return
      }
      if (event.altKey && !event.metaKey && !event.ctrlKey && event.key === 'F8') {
        if (paused) {
          event.preventDefault()
          setDebugPanelOpen(true)
          setDebugEvaluateOpen(true)
        }
        return
      }
      if (event.altKey && !event.metaKey && !event.ctrlKey && event.key === 'F9') {
        if (paused) {
          event.preventDefault()
          void panel.debug.runToCursor()
        }
        return
      }
      if (event.altKey && !event.metaKey && !event.ctrlKey && event.key === 'F10') {
        if (paused) {
          event.preventDefault()
          panel.debug.showExecutionPoint()
        }
        return
      }
      if (
        event.altKey &&
        event.shiftKey &&
        !event.metaKey &&
        !event.ctrlKey &&
        event.key === 'F7'
      ) {
        if (paused) {
          event.preventDefault()
          void panel.debug.step('into')
        }
        return
      }
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return
      }
      if (event.key === 'F8' && paused) {
        event.preventDefault()
        void panel.debug.step(event.shiftKey ? 'out' : 'over')
        return
      }
      if (event.key === 'F7' && paused && !event.shiftKey) {
        event.preventDefault()
        void panel.debug.step('into')
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [configDialogOpen, enabled, javaFileActive, panel])

  const value = useMemo<JavaToolingContextValue>(
    () => ({
      ...panel,
      enabled,
      configDialogOpen,
      setConfigDialogOpen,
      openConfigDialog: () => setConfigDialogOpen(true),
      debugPanelOpen,
      setDebugPanelOpen,
      debugView,
      setDebugView,
      debugEvaluateOpen,
      setDebugEvaluateOpen,
      debugBreakpointsOpen,
      setDebugBreakpointsOpen
    }),
    [
      configDialogOpen,
      debugBreakpointsOpen,
      debugEvaluateOpen,
      debugPanelOpen,
      debugView,
      enabled,
      panel
    ]
  )
  return <JavaToolingContext.Provider value={value}>{children}</JavaToolingContext.Provider>
}
