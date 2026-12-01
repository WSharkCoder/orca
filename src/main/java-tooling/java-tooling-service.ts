import { connect } from 'node:net'
import type { MavenProjectModel } from '../../shared/java-tooling/maven/maven-project-model'
import type {
  JavaBreakpoint,
  JavaDebugCommand,
  JavaDebugEvent
} from '../../shared/java-tooling/debug/java-debug-protocol'
import type {
  JavaRunConfiguration,
  JavaRunLogEvent,
  JavaRunMode,
  JavaRunStatus
} from '../../shared/java-tooling/run/java-run-configuration'
import type { JavaDebugCommandResult } from '../../shared/java-tooling/protocol/java-tooling-protocol'
import { JavaDebugSession } from './debug/java-debug-session'
import { MavenProjectResolver } from './maven/maven-project-resolver'
import { JavaRunConfigStore } from './run/java-run-config-store'
import { TomcatRunManager } from './run/tomcat-run-manager'

async function waitForPort(port: number, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const open = await new Promise<boolean>((resolve) => {
      const socket = connect({ host: '127.0.0.1', port }, () => {
        socket.destroy()
        resolve(true)
      })
      socket.on('error', () => {
        socket.destroy()
        resolve(false)
      })
      socket.setTimeout(500, () => {
        socket.destroy()
        resolve(false)
      })
    })
    if (open) {
      return
    }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error(`Timed out waiting for the JVM debug port ${port}.`)
}

export class JavaToolingService {
  private readonly maven = new MavenProjectResolver()
  private readonly configs = new JavaRunConfigStore()
  private readonly tomcat = new TomcatRunManager()
  private debug: { worktreeId: string; session: JavaDebugSession } | null = null

  constructor(
    private readonly emitLog: (event: JavaRunLogEvent) => void,
    private readonly emitStatus: (worktreeId: string, status: JavaRunStatus) => void,
    private readonly emitDebugEvent: (worktreeId: string, event: JavaDebugEvent) => void
  ) {}

  mavenModel(worktreeId: string): MavenProjectModel | null {
    return this.maven.get(worktreeId)
  }

  resolveMaven(worktreeId: string, rootPath: string): Promise<MavenProjectModel> {
    return this.maven.resolve(worktreeId, rootPath)
  }

  async getRunConfiguration(worktreeId: string, rootPath: string): Promise<JavaRunConfiguration> {
    return this.configs.get(worktreeId, rootPath, this.maven.get(worktreeId))
  }

  async saveRunConfiguration(
    worktreeId: string,
    rootPath: string,
    config: JavaRunConfiguration
  ): Promise<JavaRunConfiguration> {
    return this.configs.save(worktreeId, rootPath, this.maven.get(worktreeId), config)
  }

  runStatus(worktreeId: string): JavaRunStatus {
    return this.tomcat.status(worktreeId)
  }

  async startRun(
    worktreeId: string,
    rootPath: string,
    mode: JavaRunMode,
    config: JavaRunConfiguration,
    breakpoints: readonly JavaBreakpoint[]
  ): Promise<JavaRunStatus> {
    let model = this.maven.get(worktreeId)
    if (!model || model.status !== 'ready') {
      model = await this.maven.resolve(worktreeId, rootPath)
    }
    if (model.status !== 'ready') {
      throw new Error(model.error ?? 'Maven project could not be resolved.')
    }
    await this.disconnectDebug()
    const saved = await this.configs.save(worktreeId, rootPath, model, config)
    const status = await this.tomcat.start(worktreeId, rootPath, saved, model, mode, {
      onLog: (event) => this.emitLog(event),
      onStatus: (next) => this.emitStatus(worktreeId, next)
    })
    if (mode !== 'debug') {
      return status
    }
    try {
      await waitForPort(saved.debugPort, 90_000)
      let session: JavaDebugSession | null = null
      session = await JavaDebugSession.attach('127.0.0.1', saved.debugPort, {
        onEvent: (event) => {
          if (event.type === 'disconnected' && session && this.debug?.session === session) {
            this.debug = null
          }
          this.emitDebugEvent(worktreeId, event)
        }
      })
      this.debug = { worktreeId, session }
      await session.setBreakpoints(breakpoints)
      await session.resume()
      this.emitDebugEvent(worktreeId, { type: 'ready' })
      return status
    } catch (error) {
      await this.tomcat.stop(worktreeId)
      throw error
    }
  }

  async debugCommand(
    worktreeId: string,
    command: JavaDebugCommand
  ): Promise<JavaDebugCommandResult> {
    if (!this.debug || this.debug.worktreeId !== worktreeId) {
      throw new Error('No active Java debug session for this workspace.')
    }
    const session = this.debug.session
    switch (command.type) {
      case 'resume':
        await session.resume()
        return {}
      case 'step':
        await session.step(command.kind, command.threadId)
        return {}
      case 'threads':
        return { threads: await session.threads() }
      case 'frames':
        return { frames: await session.frames(command.threadId) }
      case 'variables':
        return { variables: await session.variables(command.threadId, command.frameIndex) }
      case 'setBreakpoints':
        await session.setBreakpoints(command.breakpoints)
        return {}
      case 'disconnect':
        await this.disconnectDebug()
        return {}
    }
  }

  async stopRun(worktreeId: string): Promise<JavaRunStatus> {
    await this.disconnectDebug()
    return this.tomcat.stop(worktreeId)
  }

  private async disconnectDebug(): Promise<void> {
    const current = this.debug
    this.debug = null
    if (current) {
      await current.session.disconnect()
    }
  }
}
