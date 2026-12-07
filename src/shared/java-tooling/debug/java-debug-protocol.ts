export type JavaBreakpointKind = 'line' | 'method' | 'exception'

export type JavaBreakpoint = {
  kind?: JavaBreakpointKind
  filePath: string
  line: number
  sourceName: string
  enabled: boolean
  className?: string
  methodName?: string
  caught?: boolean
  uncaught?: boolean
}

export type JavaDebugLocation = {
  threadId: number
  sourceName: string
  line: number
  className: string
  methodName: string
}

export type JavaDebugEvent =
  | { type: 'ready' }
  | {
      type: 'location'
      kind: 'breakpoint' | 'step' | 'pause' | 'frame' | 'method' | 'exception'
      location: JavaDebugLocation
    }
  | { type: 'disconnected' }

export type JavaDebugThreadStatus =
  | 'MONITOR'
  | 'NOT_STARTED'
  | 'RUNNING'
  | 'SLEEPING'
  | 'UNKNOWN'
  | 'WAIT'
  | 'ZOMBIE'

export type JavaDebugThread = {
  id: number
  name: string
  suspended: boolean
  status: JavaDebugThreadStatus
  groupName?: string
}

export type JavaDebugFrame = {
  index: number
  className: string
  methodName: string
  sourceName: string
  line: number
}

export type JavaDebugVariable = {
  name: string
  typeName: string
  value: string
}

export type JavaStepKind = 'over' | 'into' | 'out'

export type JavaDebugCommand =
  | { type: 'resume' }
  | { type: 'pause' }
  | { type: 'step'; kind: JavaStepKind; threadId: number }
  | { type: 'threads' }
  | { type: 'frames'; threadId: number }
  | { type: 'variables'; threadId: number; frameIndex: number }
  | { type: 'setBreakpoints'; breakpoints: JavaBreakpoint[] }
  | { type: 'setMuted'; muted: boolean }
  | { type: 'dropFrame'; threadId: number; frameIndex: number }
  | { type: 'evaluate'; threadId: number; frameIndex: number; expression: string }
  | { type: 'reloadClasses' }
  | { type: 'disconnect' }
