export type JavaRuntimeKind = 'jdk' | 'tomcat'

export type JavaRuntimeSource = 'sdkman' | 'environment' | 'system'

export type JavaRuntimeCandidate = {
  path: string
  label: string
  version: string
  source: JavaRuntimeSource
  preferred: boolean
}

export type JavaRuntimeCandidates = {
  jdks: JavaRuntimeCandidate[]
  tomcats: JavaRuntimeCandidate[]
}
