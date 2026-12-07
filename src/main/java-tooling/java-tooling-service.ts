import path from 'node:path'
import type { MavenProjectModel } from '../../shared/java-tooling/maven/maven-project-model'
import type {
  JavaBreakpoint,
  JavaDebugCommand,
  JavaDebugEvent
} from '../../shared/java-tooling/debug/java-debug-protocol'
import type { JavaMavenSettings } from '../../shared/java-tooling/maven/maven-settings'
import type {
  JavaRunConfiguration,
  JavaRunLogEvent,
  JavaRunMode,
  JavaRunStatus
} from '../../shared/java-tooling/run/java-run-configuration'
import type {
  JavaDebugCommandResult,
  JavaMavenGoalResult
} from '../../shared/java-tooling/protocol/java-tooling-protocol'
import type { JavaRuntimeCandidates } from '../../shared/java-tooling/run/java-runtime-candidate'
import { JavaDebugSession } from './debug/java-debug-session'
import { MavenClassReloader } from './debug/maven-class-reload'
import { MavenProjectResolver } from './maven/maven-project-resolver'
import { resolveMavenProgram, runMaven } from './maven/maven-process'
import { JavaRunConfigStore } from './run/java-run-config-store'
import { discoverJavaRuntimes } from './run/java-runtime-discovery'
import { findJavaPortConflict } from './run/java-port-conflict'
import { JavaMavenSettingsStore } from './maven/maven-settings-store'
import { TomcatRunManager } from './run/tomcat-run-manager'
import { SpringBootRunManager } from './run/spring-boot-run-manager'

export class JavaToolingService {
  private readonly maven = new MavenProjectResolver()
  private readonly configs = new JavaRunConfigStore()
  private readonly mavenSettings = new JavaMavenSettingsStore()
  private readonly tomcat = new TomcatRunManager()
  private readonly springBoot = new SpringBootRunManager()
  private readonly classReloader = new MavenClassReloader()
  private readonly runTargets = new Map<string, 'tomcat' | 'spring-boot'>()
  private debug: { worktreeId: string; session: JavaDebugSession } | null = null

  constructor(
    private readonly emitLog: (event: JavaRunLogEvent) => void,
    private readonly emitStatus: (worktreeId: string, status: JavaRunStatus) => void,
    private readonly emitDebugEvent: (worktreeId: string, event: JavaDebugEvent) => void
  ) {}

  mavenModel(worktreeId: string): MavenProjectModel | null {
    return this.maven.get(worktreeId)
  }

  async getEnvironment(worktreeId: string, rootPath: string): Promise<Record<string, string>> {
    const target = this.runTargets.get(worktreeId)
    const active =
      target === 'spring-boot'
        ? this.springBoot.environment(worktreeId)
        : this.tomcat.environment(worktreeId)
    if (active) {
      return active
    }
    const config = await this.configs.get(worktreeId, rootPath, this.maven.get(worktreeId))
    return config.environmentVariables ?? {}
  }

  async getMavenSettings(worktreeId: string): Promise<JavaMavenSettings> {
    return this.mavenSettings.get(worktreeId)
  }

  async saveMavenSettings(
    worktreeId: string,
    settings: JavaMavenSettings
  ): Promise<JavaMavenSettings> {
    const saved = await this.mavenSettings.save(worktreeId, settings)
    this.maven.dispose(worktreeId)
    return saved
  }

  async resolveMaven(worktreeId: string, rootPath: string): Promise<MavenProjectModel> {
    return this.maven.resolve(worktreeId, rootPath, await this.mavenSettings.get(worktreeId))
  }

  async runMavenGoal(
    worktreeId: string,
    rootPath: string,
    goal: string
  ): Promise<JavaMavenGoalResult> {
    const model = this.maven.get(worktreeId)
    const pomPath = model?.pomPath ?? path.join(rootPath, 'pom.xml')
    const settings = await this.mavenSettings.get(worktreeId)
    const program = await resolveMavenProgram(rootPath, settings)
    const result = await runMaven(
      program,
      rootPath,
      ['-f', pomPath, goal],
      settings,
      undefined,
      (stream, text) => this.emitLog({ worktreeId, stream, source: 'maven', text })
    )
    return { code: result.code, stdout: result.stdout, stderr: result.stderr }
  }

  async getRunConfiguration(worktreeId: string, rootPath: string): Promise<JavaRunConfiguration> {
    return this.configs.get(worktreeId, rootPath, this.maven.get(worktreeId))
  }

  async discoverRuntimes(): Promise<JavaRuntimeCandidates> {
    return discoverJavaRuntimes()
  }

  async saveRunConfiguration(
    worktreeId: string,
    rootPath: string,
    config: JavaRunConfiguration
  ): Promise<JavaRunConfiguration> {
    return this.configs.save(worktreeId, rootPath, this.maven.get(worktreeId), config)
  }

  runStatus(worktreeId: string): JavaRunStatus {
    return this.runTargets.get(worktreeId) === 'spring-boot'
      ? this.springBoot.status(worktreeId)
      : this.tomcat.status(worktreeId)
  }

  async startRun(
    worktreeId: string,
    rootPath: string,
    mode: JavaRunMode,
    config: JavaRunConfiguration,
    breakpoints: readonly JavaBreakpoint[]
  ): Promise<JavaRunStatus> {
    if (this.runTargets.has(worktreeId)) {
      throw new Error('A Java run is already active for this workspace. Stop it first.')
    }
    const requested =
      config.activeTarget === 'spring-boot' && config.springBoot ? config.springBoot : config
    const conflict = await findJavaPortConflict({
      httpPort: requested.httpPort,
      debugPort: requested.debugPort,
      mode
    })
    if (conflict) {
      throw new Error(conflict)
    }
    const mavenSettings = await this.mavenSettings.get(worktreeId)
    let model = this.maven.get(worktreeId)
    if (!model || model.status !== 'ready') {
      model = await this.maven.resolve(worktreeId, rootPath, mavenSettings)
    }
    if (model.status !== 'ready') {
      throw new Error(model.error ?? 'Maven project could not be resolved.')
    }
    await this.disconnectDebug()
    const saved = await this.configs.save(worktreeId, rootPath, model, config)
    const target = saved.activeTarget === 'spring-boot' ? 'spring-boot' : 'tomcat'
    this.runTargets.set(worktreeId, target)
    const callbacks = {
      onLog: (event: JavaRunLogEvent) => this.emitLog(event),
      onStatus: (next: JavaRunStatus) => this.emitStatus(worktreeId, next)
    }
    let status: JavaRunStatus
    try {
      status =
        target === 'spring-boot' && saved.springBoot
          ? await this.springBoot.start(worktreeId, rootPath, saved.springBoot, mode, callbacks)
          : await this.tomcat.start(worktreeId, rootPath, saved, model, mode, callbacks)
    } catch (error) {
      this.runTargets.delete(worktreeId)
      throw error
    }
    if (mode !== 'debug') {
      return status
    }
    const debugPort =
      target === 'spring-boot' && saved.springBoot ? saved.springBoot.debugPort : saved.debugPort
    const jdkHome =
      target === 'spring-boot' && saved.springBoot ? saved.springBoot.jdkHome : saved.jdkHome
    try {
      let session: JavaDebugSession | null = null
      session = await JavaDebugSession.attach(
        '127.0.0.1',
        debugPort,
        {
          onEvent: (event) => {
            if (event.type === 'disconnected' && session && this.debug?.session === session) {
              this.debug = null
            }
            this.emitDebugEvent(worktreeId, event)
          }
        },
        jdkHome
      )
      this.debug = { worktreeId, session }
      await this.classReloader.capture(worktreeId, model).catch(() => {})
      await session.setBreakpoints(breakpoints)
      await session.resume()
      this.emitDebugEvent(worktreeId, { type: 'ready' })
      return status
    } catch (error) {
      await (target === 'spring-boot'
        ? this.springBoot.stop(worktreeId)
        : this.tomcat.stop(worktreeId))
      this.runTargets.delete(worktreeId)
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
      case 'pause':
        await session.pause()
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
      case 'setMuted':
        await session.setMuted(command.muted)
        return {}
      case 'dropFrame':
        await session.dropFrame(command.threadId, command.frameIndex)
        return {}
      case 'evaluate':
        return {
          evaluated: await session.evaluate(
            command.threadId,
            command.frameIndex,
            command.expression
          )
        }
      case 'reloadClasses': {
        const model = this.maven.get(worktreeId)
        if (!model) {
          throw new Error('Maven project is not resolved.')
        }
        const result = await this.classReloader.reload({
          worktreeId,
          model,
          settings: await this.mavenSettings.get(worktreeId),
          session
        })
        return {
          redefined: result.redefined,
          redefinedFailed: result.failed,
          classesChanged: result.changed
        }
      }
      case 'disconnect':
        await this.disconnectDebug()
        return {}
    }
  }

  async stopRun(worktreeId: string): Promise<JavaRunStatus> {
    this.classReloader.clear(worktreeId)
    await this.disconnectDebug()
    const target = this.runTargets.get(worktreeId)
    this.runTargets.delete(worktreeId)
    return target === 'spring-boot'
      ? this.springBoot.stop(worktreeId)
      : this.tomcat.stop(worktreeId)
  }

  /** App quit: stop every run and debug child process group without waiting for IPC teardown. */
  terminateAllNow(): void {
    const debug = this.debug
    this.debug = null
    debug?.session.terminateNow()
    this.tomcat.terminateAllNow()
    this.springBoot.terminateAllNow()
    this.runTargets.clear()
  }

  private async disconnectDebug(): Promise<void> {
    const current = this.debug
    this.debug = null
    if (current) {
      await current.session.disconnect()
    }
  }
}
