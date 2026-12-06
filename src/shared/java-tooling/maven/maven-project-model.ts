export type MavenResolutionStatus = 'idle' | 'resolving' | 'ready' | 'failed'

export type MavenModuleModel = {
  pomPath: string
  artifactId: string
  packaging: string
  sourceRoots: string[]
  testSourceRoots: string[]
  warPath: string | null
}

export type MavenDependencyModel = {
  jarPath: string
  name: string
  groupId: string
  artifactId: string
  version: string
  sourceJarPath: string | null
  sourceFiles: string[]
}

export type MavenProjectModel = {
  rootPath: string
  pomPath: string
  modules: MavenModuleModel[]
  classpath: string[]
  dependencies?: MavenDependencyModel[]
  dependencySourceFiles?: string[]
  status: MavenResolutionStatus
  error?: string
  resolvedAt?: number
}
