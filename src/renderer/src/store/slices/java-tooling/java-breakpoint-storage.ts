import type {
  JavaBreakpoint,
  JavaBreakpointKind
} from '../../../../../shared/java-tooling/debug/java-debug-protocol'

const STORAGE_KEY = 'orca.javaBreakpoints.v1'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isBreakpointKind(value: unknown): value is JavaBreakpointKind {
  return value === 'line' || value === 'method' || value === 'exception'
}

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

function sanitizeBreakpoint(value: unknown): JavaBreakpoint | null {
  if (!isRecord(value)) {
    return null
  }
  const item = value
  if (
    typeof item.filePath !== 'string' ||
    typeof item.sourceName !== 'string' ||
    typeof item.line !== 'number' ||
    typeof item.enabled !== 'boolean'
  ) {
    return null
  }
  return {
    kind: isBreakpointKind(item.kind) ? item.kind : undefined,
    filePath: item.filePath,
    line: item.line,
    sourceName: item.sourceName,
    enabled: item.enabled,
    className: optionalString(item.className),
    methodName: optionalString(item.methodName),
    caught: typeof item.caught === 'boolean' ? item.caught : undefined,
    uncaught: typeof item.uncaught === 'boolean' ? item.uncaught : undefined
  }
}

export function loadJavaBreakpoints(): Record<string, JavaBreakpoint[]> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    if (!isRecord(parsed)) {
      return {}
    }
    const result: Record<string, JavaBreakpoint[]> = {}
    for (const [worktreeId, entries] of Object.entries(parsed)) {
      if (!Array.isArray(entries)) {
        continue
      }
      result[worktreeId] = entries
        .map(sanitizeBreakpoint)
        .filter((breakpoint): breakpoint is JavaBreakpoint => breakpoint !== null)
    }
    return result
  } catch {
    return {}
  }
}

export function saveJavaBreakpoints(breakpoints: Record<string, JavaBreakpoint[]>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(breakpoints))
  } catch {
    // Storage can be unavailable in private windows; breakpoints still work for this session.
  }
}
