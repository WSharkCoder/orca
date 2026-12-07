import type { StateCreator } from 'zustand'
import type { MavenProjectModel } from '../../../../../shared/java-tooling/maven/maven-project-model'
import type {
  JavaBreakpoint,
  JavaDebugLocation,
  JavaDebugVariable
} from '../../../../../shared/java-tooling/debug/java-debug-protocol'
import type {
  JavaRunConfiguration,
  JavaRunLogSource,
  JavaRunStatus
} from '../../../../../shared/java-tooling/run/java-run-configuration'
import type { AppState } from '../../types'
import { loadJavaBreakpoints, saveJavaBreakpoints } from './java-breakpoint-storage'

const MAX_RUN_LOG_CHARS = 200_000

export type JavaRunLogs = Record<JavaRunLogSource, string>

const EMPTY_RUN_LOGS: JavaRunLogs = { server: '', catalina: '', localhost: '', maven: '' }

export type JavaEditorCursor = { filePath: string; line: number }

export type JavaToolingSlice = {
  javaMavenModelByWorktree: Record<string, MavenProjectModel>
  javaRunConfigByWorktree: Record<string, JavaRunConfiguration>
  javaRunStatusByWorktree: Record<string, JavaRunStatus>
  javaRunLogByWorktree: Record<string, JavaRunLogs>
  javaBreakpointsByWorktree: Record<string, JavaBreakpoint[]>
  javaDebugLocationByWorktree: Record<string, JavaDebugLocation | null>
  javaDebugVariablesByWorktree: Record<string, JavaDebugVariable[]>
  javaDebugMutedByWorktree: Record<string, boolean>
  javaEditorCursorByWorktree: Record<string, JavaEditorCursor | null>
  setJavaMavenModel: (worktreeId: string, model: MavenProjectModel) => void
  setJavaRunConfig: (worktreeId: string, config: JavaRunConfiguration) => void
  setJavaRunStatus: (worktreeId: string, status: JavaRunStatus) => void
  appendJavaRunLog: (worktreeId: string, source: JavaRunLogSource, text: string) => void
  clearJavaRunLog: (worktreeId: string) => void
  clearJavaRunLogSource: (worktreeId: string, source: JavaRunLogSource) => void
  toggleJavaBreakpoint: (worktreeId: string, breakpoint: JavaBreakpoint) => void
  setJavaBreakpoints: (worktreeId: string, breakpoints: JavaBreakpoint[]) => void
  setJavaBreakpointEnabled: (
    worktreeId: string,
    breakpoint: JavaBreakpoint,
    enabled: boolean
  ) => void
  setJavaDebugLocation: (worktreeId: string, location: JavaDebugLocation | null) => void
  setJavaDebugVariables: (worktreeId: string, variables: JavaDebugVariable[]) => void
  setJavaDebugMuted: (worktreeId: string, muted: boolean) => void
  setJavaEditorCursor: (worktreeId: string, cursor: JavaEditorCursor | null) => void
}

export const createJavaToolingSlice: StateCreator<AppState, [], [], JavaToolingSlice> = (set) => ({
  javaMavenModelByWorktree: {},
  javaRunConfigByWorktree: {},
  javaRunStatusByWorktree: {},
  javaRunLogByWorktree: {},
  javaBreakpointsByWorktree: loadJavaBreakpoints(),
  javaDebugLocationByWorktree: {},
  javaDebugVariablesByWorktree: {},
  javaDebugMutedByWorktree: {},
  javaEditorCursorByWorktree: {},
  setJavaMavenModel: (worktreeId, model) =>
    set((state) => ({
      javaMavenModelByWorktree: { ...state.javaMavenModelByWorktree, [worktreeId]: model }
    })),
  setJavaRunConfig: (worktreeId, config) =>
    set((state) => ({
      javaRunConfigByWorktree: { ...state.javaRunConfigByWorktree, [worktreeId]: config }
    })),
  setJavaRunStatus: (worktreeId, status) =>
    set((state) => ({
      javaRunStatusByWorktree: { ...state.javaRunStatusByWorktree, [worktreeId]: status }
    })),
  appendJavaRunLog: (worktreeId, source, text) =>
    set((state) => {
      const current = state.javaRunLogByWorktree[worktreeId] ?? EMPTY_RUN_LOGS
      const next = `${current[source]}${text}`
      return {
        javaRunLogByWorktree: {
          ...state.javaRunLogByWorktree,
          [worktreeId]: { ...current, [source]: next.slice(-MAX_RUN_LOG_CHARS) }
        }
      }
    }),
  clearJavaRunLog: (worktreeId) =>
    set((state) => ({
      javaRunLogByWorktree: { ...state.javaRunLogByWorktree, [worktreeId]: { ...EMPTY_RUN_LOGS } }
    })),
  clearJavaRunLogSource: (worktreeId, source) =>
    set((state) => {
      const current = state.javaRunLogByWorktree[worktreeId] ?? EMPTY_RUN_LOGS
      return {
        javaRunLogByWorktree: {
          ...state.javaRunLogByWorktree,
          [worktreeId]: { ...current, [source]: '' }
        }
      }
    }),
  toggleJavaBreakpoint: (worktreeId, breakpoint) =>
    set((state) => {
      const current = state.javaBreakpointsByWorktree[worktreeId] ?? []
      const kind = breakpoint.kind ?? 'line'
      const exists = current.some(
        (entry) =>
          (entry.kind ?? 'line') === kind &&
          entry.filePath === breakpoint.filePath &&
          entry.line === breakpoint.line &&
          entry.methodName === breakpoint.methodName
      )
      const next = exists
        ? current.filter(
            (entry) =>
              !(
                (entry.kind ?? 'line') === kind &&
                entry.filePath === breakpoint.filePath &&
                entry.line === breakpoint.line &&
                entry.methodName === breakpoint.methodName
              )
          )
        : [...current, { ...breakpoint, enabled: true }]
      const all = { ...state.javaBreakpointsByWorktree, [worktreeId]: next }
      saveJavaBreakpoints(all)
      return { javaBreakpointsByWorktree: all }
    }),
  setJavaBreakpoints: (worktreeId, breakpoints) =>
    set((state) => {
      const all = { ...state.javaBreakpointsByWorktree, [worktreeId]: breakpoints }
      saveJavaBreakpoints(all)
      return { javaBreakpointsByWorktree: all }
    }),
  setJavaBreakpointEnabled: (worktreeId, target, enabled) =>
    set((state) => {
      const current = state.javaBreakpointsByWorktree[worktreeId] ?? []
      const kind = target.kind ?? 'line'
      const all = {
        ...state.javaBreakpointsByWorktree,
        [worktreeId]: current.map((breakpoint) =>
          (breakpoint.kind ?? 'line') === kind &&
          breakpoint.filePath === target.filePath &&
          breakpoint.line === target.line &&
          breakpoint.methodName === target.methodName
            ? { ...breakpoint, enabled }
            : breakpoint
        )
      }
      saveJavaBreakpoints(all)
      return { javaBreakpointsByWorktree: all }
    }),
  setJavaDebugLocation: (worktreeId, location) =>
    set((state) => ({
      javaDebugLocationByWorktree: {
        ...state.javaDebugLocationByWorktree,
        [worktreeId]: location
      }
    })),
  setJavaDebugVariables: (worktreeId, variables) =>
    set((state) => ({
      javaDebugVariablesByWorktree: {
        ...state.javaDebugVariablesByWorktree,
        [worktreeId]: variables
      }
    })),
  setJavaDebugMuted: (worktreeId, muted) =>
    set((state) => ({
      javaDebugMutedByWorktree: { ...state.javaDebugMutedByWorktree, [worktreeId]: muted }
    })),
  setJavaEditorCursor: (worktreeId, cursor) =>
    set((state) => ({
      javaEditorCursorByWorktree: { ...state.javaEditorCursorByWorktree, [worktreeId]: cursor }
    }))
})
