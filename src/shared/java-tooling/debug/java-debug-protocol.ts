export type JavaBreakpoint = {
  filePath: string
  line: number
  sourceName: string
  enabled: boolean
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
  | { type: 'location'; kind: 'breakpoint' | 'step'; location: JavaDebugLocation }
  | { type: 'disconnected' }

export type JavaDebugThread = {
  id: number
  name: string
  suspended: boolean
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
  | { type: 'step'; kind: JavaStepKind; threadId: number }
  | { type: 'threads' }
  | { type: 'frames'; threadId: number }
  | { type: 'variables'; threadId: number; frameIndex: number }
  | { type: 'setBreakpoints'; breakpoints: JavaBreakpoint[] }
  | { type: 'disconnect' }
