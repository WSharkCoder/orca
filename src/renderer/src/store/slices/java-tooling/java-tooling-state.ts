import type { StateCreator } from 'zustand'
import type { MavenProjectModel } from '../../../../../shared/java-tooling/maven/maven-project-model'
import type { JavaBreakpoint } from '../../../../../shared/java-tooling/debug/java-debug-protocol'
import type {
  JavaRunConfiguration,
  JavaRunStatus
} from '../../../../../shared/java-tooling/run/java-run-configuration'
import type { AppState } from '../../types'

const MAX_RUN_LOG_CHARS = 200_000

export type JavaToolingSlice = {
  javaMavenModelByWorktree: Record<string, MavenProjectModel>
  javaRunConfigByWorktree: Record<string, JavaRunConfiguration>
  javaRunStatusByWorktree: Record<string, JavaRunStatus>
  javaRunLogByWorktree: Record<string, string>
  javaBreakpointsByWorktree: Record<string, JavaBreakpoint[]>
  setJavaMavenModel: (worktreeId: string, model: MavenProjectModel) => void
  setJavaRunConfig: (worktreeId: string, config: JavaRunConfiguration) => void
  setJavaRunStatus: (worktreeId: string, status: JavaRunStatus) => void
  appendJavaRunLog: (worktreeId: string, text: string) => void
  clearJavaRunLog: (worktreeId: string) => void
  toggleJavaBreakpoint: (worktreeId: string, breakpoint: JavaBreakpoint) => void
  setJavaBreakpoints: (worktreeId: string, breakpoints: JavaBreakpoint[]) => void
}

export const createJavaToolingSlice: StateCreator<AppState, [], [], JavaToolingSlice> = (set) => ({
  javaMavenModelByWorktree: {},
  javaRunConfigByWorktree: {},
  javaRunStatusByWorktree: {},
  javaRunLogByWorktree: {},
  javaBreakpointsByWorktree: {},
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
  appendJavaRunLog: (worktreeId, text) =>
    set((state) => {
      const next = `${state.javaRunLogByWorktree[worktreeId] ?? ''}${text}`
      return {
        javaRunLogByWorktree: {
          ...state.javaRunLogByWorktree,
          [worktreeId]: next.slice(-MAX_RUN_LOG_CHARS)
        }
      }
    }),
  clearJavaRunLog: (worktreeId) =>
    set((state) => ({
      javaRunLogByWorktree: { ...state.javaRunLogByWorktree, [worktreeId]: '' }
    })),
  toggleJavaBreakpoint: (worktreeId, breakpoint) =>
    set((state) => {
      const current = state.javaBreakpointsByWorktree[worktreeId] ?? []
      const exists = current.some(
        (entry) => entry.filePath === breakpoint.filePath && entry.line === breakpoint.line
      )
      const next = exists
        ? current.filter(
            (entry) => entry.filePath !== breakpoint.filePath || entry.line !== breakpoint.line
          )
        : [...current, { ...breakpoint, enabled: true }]
      return {
        javaBreakpointsByWorktree: { ...state.javaBreakpointsByWorktree, [worktreeId]: next }
      }
    }),
  setJavaBreakpoints: (worktreeId, breakpoints) =>
    set((state) => ({
      javaBreakpointsByWorktree: { ...state.javaBreakpointsByWorktree, [worktreeId]: breakpoints }
    }))
})
