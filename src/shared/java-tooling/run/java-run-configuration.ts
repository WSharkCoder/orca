export type JavaRunMode = 'run' | 'debug'

export type JavaRunConfiguration = {
  worktreeId: string
  name: string
  modulePomPath: string
  tomcatHome: string
  contextPath: string
  httpPort: number
  debugPort: number
  vmOptions: string
}

export type JavaRunState = 'idle' | 'building' | 'starting' | 'running' | 'stopped' | 'failed'

export type JavaRunStatus = {
  state: JavaRunState
  mode: JavaRunMode | null
  message?: string
  url?: string
  debugPort?: number
}

export type JavaRunLogEvent = {
  worktreeId: string
  stream: 'stdout' | 'stderr' | 'status'
  text: string
}
