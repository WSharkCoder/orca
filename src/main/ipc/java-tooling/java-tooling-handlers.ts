import { app, BrowserWindow } from 'electron'
import type { MavenProjectModel } from '../../../shared/java-tooling/maven/maven-project-model'
import type { JavaMavenSettings } from '../../../shared/java-tooling/maven/maven-settings'
import type {
  JavaBreakpoint,
  JavaDebugCommand
} from '../../../shared/java-tooling/debug/java-debug-protocol'
import type {
  JavaRunConfiguration,
  JavaRunMode,
  JavaRunStatus
} from '../../../shared/java-tooling/run/java-run-configuration'
import type {
  JavaDebugCommandResult,
  JavaToolingWorkspace
} from '../../../shared/java-tooling/protocol/java-tooling-protocol'
import { JavaToolingService } from '../../java-tooling/java-tooling-service'
import type { Store } from '../../persistence/loading-store/store'
import path from 'node:path'
import { registerLazyIpcHandleGroup } from '../lazy-ipc-handle-group'

const JAVA_TOOLING_CHANNELS = [
  'javaTooling:resolveMaven',
  'javaTooling:mavenModel',
  'javaTooling:getMavenSettings',
  'javaTooling:saveMavenSettings',
  'javaTooling:runMavenGoal',
  'javaTooling:getEnvironment',
  'javaTooling:discoverRuntimes',
  'javaTooling:getRunConfiguration',
  'javaTooling:saveRunConfiguration',
  'javaTooling:startRun',
  'javaTooling:stopRun',
  'javaTooling:runStatus',
  'javaTooling:debugCommand'
] as const

type StartRunArgs = JavaToolingWorkspace & {
  mode: JavaRunMode
  config: JavaRunConfiguration
  breakpoints: JavaBreakpoint[]
}

let service: JavaToolingService | null = null

function broadcast(channel: string, payload: unknown): void {
  for (const window of BrowserWindow.getAllWindows()) {
    window.webContents.send(channel, payload)
  }
}

function getService(): JavaToolingService {
  service ??= new JavaToolingService(
    (event) => broadcast('javaTooling:runLog', event),
    (worktreeId, status) => broadcast('javaTooling:runStatus', { worktreeId, status }),
    (worktreeId, event) => broadcast('javaTooling:debugEvent', { worktreeId, event })
  )
  return service
}

function assertString(value: unknown, name: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`Invalid ${name}`)
  }
  return value
}

function samePath(left: string, right: string): boolean {
  const fold = (value: string): string =>
    process.platform === 'win32' ? path.resolve(value).toLowerCase() : path.resolve(value)
  return fold(left) === fold(right)
}

function authorizedRoot(store: Store, args: JavaToolingWorkspace): string {
  const rootPath = assertString(args?.rootPath, 'rootPath')
  const worktreeId = assertString(args?.worktreeId, 'worktreeId')
  const separator = worktreeId.indexOf('::')
  if (separator !== -1 && samePath(worktreeId.slice(separator + 2), rootPath)) {
    return path.resolve(rootPath)
  }
  const folder = store
    .getFolderWorkspaces()
    .find((workspace) => workspace.id === worktreeId || `folder:${workspace.id}` === worktreeId)
  if (folder && samePath(folder.folderPath, rootPath)) {
    return path.resolve(rootPath)
  }
  throw new Error('Java tooling requires an active workspace root')
}

function assertMode(value: unknown): JavaRunMode {
  if (value !== 'run' && value !== 'debug') {
    throw new Error('Invalid Java run mode')
  }
  return value
}

function assertConfig(value: unknown): JavaRunConfiguration {
  if (!value || typeof value !== 'object') {
    throw new Error('Invalid Java run configuration')
  }
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the object shape is checked here and fields are normalized by the config store.
  const config = value as JavaRunConfiguration
  if (typeof config.httpPort !== 'number' || typeof config.debugPort !== 'number') {
    throw new Error('Invalid Java run ports')
  }
  return config
}

export function registerJavaToolingHandlers(store: Store): void {
  app.once('will-quit', () => service?.terminateAllNow())
  registerLazyIpcHandleGroup(JAVA_TOOLING_CHANNELS, async (ipc) => {
    ipc.handle(
      'javaTooling:resolveMaven',
      async (_event, args: JavaToolingWorkspace): Promise<MavenProjectModel> => {
        const rootPath = authorizedRoot(store, args)
        return getService().resolveMaven(args.worktreeId, rootPath)
      }
    )
    ipc.handle('javaTooling:mavenModel', async (_event, args: JavaToolingWorkspace) => {
      assertString(args?.worktreeId, 'worktreeId')
      assertString(args?.rootPath, 'rootPath')
      return getService().mavenModel(args.worktreeId)
    })
    ipc.handle('javaTooling:getMavenSettings', async (_event, args: JavaToolingWorkspace) => {
      authorizedRoot(store, args)
      return getService().getMavenSettings(args.worktreeId)
    })
    ipc.handle(
      'javaTooling:saveMavenSettings',
      async (
        _event,
        args: JavaToolingWorkspace & { settings: JavaMavenSettings }
      ): Promise<JavaMavenSettings> => {
        authorizedRoot(store, args)
        if (!args?.settings || typeof args.settings !== 'object') {
          throw new Error('Invalid Maven settings')
        }
        return getService().saveMavenSettings(args.worktreeId, {
          ...args.settings,
          worktreeId: args.worktreeId
        })
      }
    )
    ipc.handle(
      'javaTooling:getEnvironment',
      async (_event, args: JavaToolingWorkspace): Promise<Record<string, string>> => {
        const rootPath = authorizedRoot(store, args)
        return getService().getEnvironment(args.worktreeId, rootPath)
      }
    )
    ipc.handle('javaTooling:discoverRuntimes', async (_event, args: JavaToolingWorkspace) => {
      authorizedRoot(store, args)
      return getService().discoverRuntimes()
    })
    ipc.handle(
      'javaTooling:runMavenGoal',
      async (_event, args: JavaToolingWorkspace & { goal: string }) => {
        const rootPath = authorizedRoot(store, args)
        const goal = assertString(args?.goal, 'goal')
        if (!/^[a-zA-Z0-9_.:-]+$/.test(goal)) {
          throw new Error('Invalid Maven goal')
        }
        return getService().runMavenGoal(args.worktreeId, rootPath, goal)
      }
    )
    ipc.handle(
      'javaTooling:getRunConfiguration',
      async (_event, args: JavaToolingWorkspace): Promise<JavaRunConfiguration> => {
        const rootPath = authorizedRoot(store, args)
        return getService().getRunConfiguration(args.worktreeId, rootPath)
      }
    )
    ipc.handle(
      'javaTooling:saveRunConfiguration',
      async (
        _event,
        args: JavaToolingWorkspace & { config: JavaRunConfiguration }
      ): Promise<JavaRunConfiguration> => {
        const rootPath = authorizedRoot(store, args)
        return getService().saveRunConfiguration(
          args.worktreeId,
          rootPath,
          assertConfig(args.config)
        )
      }
    )
    ipc.handle(
      'javaTooling:startRun',
      async (_event, args: StartRunArgs): Promise<JavaRunStatus> => {
        const rootPath = authorizedRoot(store, args)
        return getService().startRun(
          args.worktreeId,
          rootPath,
          assertMode(args.mode),
          assertConfig(args.config),
          Array.isArray(args.breakpoints) ? args.breakpoints : []
        )
      }
    )
    ipc.handle(
      'javaTooling:stopRun',
      async (_event, args: JavaToolingWorkspace): Promise<JavaRunStatus> => {
        assertString(args?.worktreeId, 'worktreeId')
        assertString(args?.rootPath, 'rootPath')
        return getService().stopRun(args.worktreeId)
      }
    )
    ipc.handle('javaTooling:runStatus', async (_event, args: JavaToolingWorkspace) => {
      assertString(args?.worktreeId, 'worktreeId')
      assertString(args?.rootPath, 'rootPath')
      return getService().runStatus(args.worktreeId)
    })
    ipc.handle(
      'javaTooling:debugCommand',
      async (
        _event,
        args: JavaToolingWorkspace & { command: JavaDebugCommand }
      ): Promise<JavaDebugCommandResult> => {
        assertString(args?.worktreeId, 'worktreeId')
        assertString(args?.rootPath, 'rootPath')
        if (!args?.command || typeof args.command.type !== 'string') {
          throw new Error('Invalid Java debug command')
        }
        return getService().debugCommand(args.worktreeId, args.command)
      }
    )
  })
}

export function disposeJavaTooling(): void {
  service = null
}
