import type {
  JavaBreakpoint,
  JavaDebugCommand,
  JavaDebugLocation,
  JavaDebugVariable
} from '../../../../../shared/java-tooling/debug/java-debug-protocol'
import type { JavaDebugCommandResult } from '../../../../../shared/java-tooling/protocol/java-tooling-protocol'
import { useAppStore } from '@/store'
import type { JavaDebugView } from './java-debug-view'

export async function resumeJavaDebugToCursor({
  command,
  breakpoints,
  worktreeId,
  tempBreakpointRef,
  setDebugLocation,
  setDebugVariables,
  setView
}: {
  command: (command: JavaDebugCommand) => Promise<JavaDebugCommandResult>
  breakpoints: readonly JavaBreakpoint[]
  worktreeId: string
  tempBreakpointRef: { current: JavaBreakpoint | null }
  setDebugLocation: (worktreeId: string, location: JavaDebugLocation | null) => void
  setDebugVariables: (worktreeId: string, variables: JavaDebugVariable[]) => void
  setView: (updater: (current: JavaDebugView) => JavaDebugView) => void
}): Promise<boolean> {
  const cursor = useAppStore.getState().javaEditorCursorByWorktree[worktreeId]
  if (!cursor) {
    return false
  }
  const sourceName = cursor.filePath.split(/[\\/]/).at(-1) ?? cursor.filePath
  const exists = breakpoints.some(
    (breakpoint) => breakpoint.filePath === cursor.filePath && breakpoint.line === cursor.line
  )
  if (!exists) {
    const temporary: JavaBreakpoint = {
      filePath: cursor.filePath,
      line: cursor.line,
      sourceName,
      enabled: true
    }
    tempBreakpointRef.current = temporary
    await command({ type: 'setBreakpoints', breakpoints: [...breakpoints, temporary] })
  }
  await command({ type: 'resume' })
  setDebugLocation(worktreeId, null)
  setDebugVariables(worktreeId, [])
  setView((current) => ({ ...current, phase: 'running', location: null }))
  return true
}
