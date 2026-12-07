export type JavaRunMode = 'run' | 'debug'

export type JavaSpringBootConfiguration = {
  name: string
  modulePomPath: string
  mainClass: string
  jdkHome: string
  httpPort: number
  debugPort: number
  vmOptions: string
  programArguments: string
  activeProfiles: string
  environmentVariables?: Record<string, string>
}

export type JavaRunTarget = 'tomcat' | 'spring-boot'

export type JavaRunConfiguration = {
  worktreeId: string
  activeTarget?: JavaRunTarget
  name: string
  modulePomPath: string
  tomcatHome: string
  jdkHome?: string
  contextPath: string
  httpPort: number
  debugPort: number
  vmOptions: string
  environmentVariables?: Record<string, string>
  springBoot?: JavaSpringBootConfiguration
}

export type JavaRunState = 'idle' | 'building' | 'starting' | 'running' | 'stopped' | 'failed'

export type JavaRunStatus = {
  state: JavaRunState
  mode: JavaRunMode | null
  message?: string
  url?: string
  debugPort?: number
}

export type JavaRunLogSource = 'server' | 'catalina' | 'localhost' | 'maven'

export type JavaRunLogEvent = {
  worktreeId: string
  stream: 'stdout' | 'stderr' | 'status'
  source?: JavaRunLogSource
  text: string
}
