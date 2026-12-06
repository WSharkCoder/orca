import type {
  JavaDebugFrame,
  JavaDebugLocation,
  JavaDebugThread,
  JavaDebugVariable
} from '../../../../../shared/java-tooling/debug/java-debug-protocol'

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

export const IDLE_DEBUG_VIEW: JavaDebugView = {
  phase: 'idle',
  location: null,
  threads: [],
  frames: [],
  variables: [],
  selectedThreadId: null,
  selectedFrameIndex: 0
}
