export type MavenResolutionStatus = 'idle' | 'resolving' | 'ready' | 'failed'

export type MavenModuleModel = {
  pomPath: string
  artifactId: string
  packaging: string
  sourceRoots: string[]
  testSourceRoots: string[]
  warPath: string | null
}

export type MavenProjectModel = {
  rootPath: string
  pomPath: string
  modules: MavenModuleModel[]
  classpath: string[]
  dependencySourceFiles?: string[]
  status: MavenResolutionStatus
  error?: string
  resolvedAt?: number
}
