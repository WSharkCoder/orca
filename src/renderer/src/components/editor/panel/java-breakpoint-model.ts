import type { JavaBreakpoint } from '../../../../../shared/java-tooling/debug/java-debug-protocol'
import { openCodeLocation } from '../code-intelligence/navigation/open-code-location'

export const NO_BREAKPOINTS: JavaBreakpoint[] = []

export function breakpointKey(breakpoint: JavaBreakpoint): string {
  return `${breakpoint.kind ?? 'line'}:${breakpoint.filePath}:${breakpoint.line}:${breakpoint.methodName ?? ''}`
}

export function fileName(filePath: string): string {
  return filePath.split(/[\\/]/).at(-1) ?? filePath
}

export function isExceptionBreakpoint(breakpoint: JavaBreakpoint): boolean {
  return breakpoint.kind === 'exception'
}

export function revealBreakpoint(breakpoint: JavaBreakpoint): void {
  if (!breakpoint.filePath) {
    return
  }
  openCodeLocation({
    filePath: breakpoint.filePath,
    range: {
      startLine: breakpoint.line,
      startColumn: 1,
      endLine: breakpoint.line,
      endColumn: 1
    }
  })
}
