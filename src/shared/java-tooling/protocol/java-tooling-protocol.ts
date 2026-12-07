import type { MavenProjectModel } from '../maven/maven-project-model'
import type { JavaMavenSettings } from '../maven/maven-settings'
import type { JavaRuntimeCandidates } from '../run/java-runtime-candidate'
import type {
  JavaRunConfiguration,
  JavaRunLogEvent,
  JavaRunMode,
  JavaRunStatus
} from '../run/java-run-configuration'
import type {
  JavaBreakpoint,
  JavaDebugCommand,
  JavaDebugEvent,
  JavaDebugFrame,
  JavaDebugThread,
  JavaDebugVariable
} from '../debug/java-debug-protocol'

export type JavaToolingWorkspace = {
  worktreeId: string
  rootPath: string
}

export type JavaMavenGoalResult = {
  code: number | null
  stdout: string
  stderr: string
}

export type JavaRunStartPayload = JavaToolingWorkspace & {
  mode: JavaRunMode
  config: JavaRunConfiguration
  breakpoints: JavaBreakpoint[]
}

export type JavaDebugCommandPayload = JavaToolingWorkspace & {
  command: JavaDebugCommand
}

export type JavaDebugCommandResult = {
  threads?: JavaDebugThread[]
  frames?: JavaDebugFrame[]
  variables?: JavaDebugVariable[]
  evaluated?: { value: string; typeName: string }
  redefined?: number
  redefinedFailed?: number
  classesChanged?: number
}

export type JavaToolingApi = {
  resolveMaven: (args: JavaToolingWorkspace) => Promise<MavenProjectModel>
  mavenModel: (args: JavaToolingWorkspace) => Promise<MavenProjectModel | null>
  getMavenSettings: (args: JavaToolingWorkspace) => Promise<JavaMavenSettings>
  saveMavenSettings: (
    args: JavaToolingWorkspace & { settings: JavaMavenSettings }
  ) => Promise<JavaMavenSettings>
  runMavenGoal: (args: JavaToolingWorkspace & { goal: string }) => Promise<JavaMavenGoalResult>
  getEnvironment: (args: JavaToolingWorkspace) => Promise<Record<string, string>>
  discoverRuntimes: (args: JavaToolingWorkspace) => Promise<JavaRuntimeCandidates>
  getRunConfiguration: (args: JavaToolingWorkspace) => Promise<JavaRunConfiguration>
  saveRunConfiguration: (
    args: JavaToolingWorkspace & { config: JavaRunConfiguration }
  ) => Promise<JavaRunConfiguration>
  startRun: (args: JavaRunStartPayload) => Promise<JavaRunStatus>
  stopRun: (args: JavaToolingWorkspace) => Promise<JavaRunStatus>
  runStatus: (args: JavaToolingWorkspace) => Promise<JavaRunStatus>
  onRunLog: (listener: (event: JavaRunLogEvent) => void) => () => void
  onRunStatus: (
    listener: (event: { worktreeId: string; status: JavaRunStatus }) => void
  ) => () => void
  debugCommand: (args: JavaDebugCommandPayload) => Promise<JavaDebugCommandResult>
  onDebugEvent: (
    listener: (event: { worktreeId: string; event: JavaDebugEvent }) => void
  ) => () => void
}
