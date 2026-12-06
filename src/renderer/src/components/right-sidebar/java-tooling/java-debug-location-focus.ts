import type {
  JavaBreakpoint,
  JavaDebugLocation
} from '../../../../../shared/java-tooling/debug/java-debug-protocol'
import { openCodeLocation } from '../../editor/code-intelligence/navigation/open-code-location'

export function focusJavaDebugLocation(
  location: JavaDebugLocation,
  breakpoints: readonly JavaBreakpoint[],
  worktreeId: string | null,
  rootPath: string
): void {
  const range = {
    startLine: location.line,
    startColumn: 1,
    endLine: location.line,
    endColumn: 1
  }
  const breakpoint = breakpoints.find(
    (candidate) => candidate.sourceName === location.sourceName && candidate.line === location.line
  )
  if (breakpoint) {
    openCodeLocation({ filePath: breakpoint.filePath, range })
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
        openCodeLocation({ filePath: match.filePath, range })
      }
    })
    .catch(() => {})
}
