import type { ChildProcess } from 'node:child_process'
import { spawnProcess } from '@orca/process-host'
import {
  signalProcessTree,
  forceTerminateProcessTree
} from '@orca/process-host/process-tree-termination'
import type {
  JavaRunLogEvent,
  JavaRunMode,
  JavaRunStatus,
  JavaSpringBootConfiguration
} from '../../../shared/java-tooling/run/java-run-configuration'
import {
  mavenSettingsArgs,
  resolveMavenProgram,
  type MavenCommandSettings
} from '../maven/maven-process'

type RunCallbacks = {
  onLog: (event: JavaRunLogEvent) => void
  onStatus: (status: JavaRunStatus) => void
}

type Session = {
  child: ChildProcess
  mode: JavaRunMode
  status: JavaRunStatus
  stopping: boolean
  startupTimer: ReturnType<typeof setTimeout> | null
  environment: Record<string, string>
}

const IDLE_STATUS: JavaRunStatus = { state: 'idle', mode: null }

function waitForExit(child: ChildProcess, timeoutMs: number): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) {
    return Promise.resolve()
  }
  return new Promise((resolve) => {
    const onExit = (): void => {
      clearTimeout(timer)
      resolve()
    }
    const timer = setTimeout(() => {
      child.removeListener('exit', onExit)
      resolve()
    }, timeoutMs)
    child.once('exit', onExit)
  })
}

function debugAgent(port: number): string {
  return `-agentlib:jdwp=transport=dt_socket,server=y,suspend=y,address=127.0.0.1:${port}`
}

function statusFor(config: JavaSpringBootConfiguration, mode: JavaRunMode): JavaRunStatus {
  return {
    state: 'starting',
    mode,
    url: `http://localhost:${config.httpPort}/`,
    debugPort: mode === 'debug' ? config.debugPort : undefined
  }
}

function mavenArgs(config: JavaSpringBootConfiguration, mode: JavaRunMode): string[] {
  const args = ['-f', config.modulePomPath, 'spring-boot:run', '-Dspring-boot.run.fork=true']
  const jvmArguments = [
    config.vmOptions.trim(),
    mode === 'debug' ? debugAgent(config.debugPort) : ''
  ]
    .filter(Boolean)
    .join(' ')
  if (jvmArguments) {
    args.push(`-Dspring-boot.run.jvmArguments=${jvmArguments}`)
  }
  const programArguments = [config.programArguments.trim(), `--server.port=${config.httpPort}`]
    .filter(Boolean)
    .join(' ')
  args.push(`-Dspring-boot.run.arguments=${programArguments}`)
  if (config.activeProfiles.trim()) {
    args.push(`-Dspring-boot.run.profiles=${config.activeProfiles.trim()}`)
  }
  return args
}

export class SpringBootRunManager {
  private readonly sessions = new Map<string, Session>()

  status(worktreeId: string): JavaRunStatus {
    return this.sessions.get(worktreeId)?.status ?? IDLE_STATUS
  }

  environment(worktreeId: string): Record<string, string> | null {
    return this.sessions.get(worktreeId)?.environment ?? null
  }

  async start(
    worktreeId: string,
    rootPath: string,
    config: JavaSpringBootConfiguration,
    mode: JavaRunMode,
    callbacks: RunCallbacks,
    mavenSettings?: MavenCommandSettings
  ): Promise<JavaRunStatus> {
    const existing = this.sessions.get(worktreeId)
    if (existing) {
      if (
        !existing.stopping &&
        existing.status.state !== 'stopped' &&
        existing.status.state !== 'failed'
      ) {
        throw new Error('A Spring Boot run is already active for this workspace.')
      }
      await waitForExit(existing.child, 10_000)
      this.sessions.delete(worktreeId)
    }
    const publish = (status: JavaRunStatus): void => {
      const session = this.sessions.get(worktreeId)
      if (session) {
        session.status = status
      }
      callbacks.onStatus(status)
    }
    const log = (stream: JavaRunLogEvent['stream'], text: string): void => {
      callbacks.onLog({ worktreeId, stream, source: 'server', text })
    }
    publish({ state: 'building', mode, message: 'Starting Spring Boot with Maven…' })
    const program = await resolveMavenProgram(rootPath, mavenSettings)
    const jdkHome = config.jdkHome.trim()
    const environment = {
      ...process.env,
      ...config.environmentVariables,
      ...(jdkHome ? { JAVA_HOME: jdkHome } : {})
    }
    const child = spawnProcess({
      program,
      args: [...mavenSettingsArgs(mavenSettings), ...mavenArgs(config, mode)],
      cwd: rootPath,
      env: environment,
      detached: process.platform !== 'win32'
    })
    const environmentSnapshot = Object.fromEntries(
      Object.entries(environment).filter(
        (entry): entry is [string, string] => typeof entry[1] === 'string'
      )
    )
    const session: Session = {
      child,
      mode,
      status: statusFor(config, mode),
      stopping: false,
      startupTimer: null,
      environment: environmentSnapshot
    }
    this.sessions.set(worktreeId, session)
    publish(session.status)
    log('status', `Starting Spring Boot on ${session.status.url}`)
    const markRunning = (): void => {
      if (session.status.state !== 'starting') {
        return
      }
      if (session.startupTimer) {
        clearTimeout(session.startupTimer)
        session.startupTimer = null
      }
      publish({ ...session.status, state: 'running', message: undefined })
    }
    const onOutput =
      (stream: 'stdout' | 'stderr') =>
      (chunk: Buffer | string): void => {
        const text = chunk.toString()
        log(stream, text)
        if (/Started .* in \d|Tomcat started on port|LiveReload server is running/.test(text)) {
          markRunning()
        }
      }
    child.stdout?.on('data', onOutput('stdout'))
    child.stderr?.on('data', onOutput('stderr'))
    child.on('error', (error) => {
      if (session.startupTimer) {
        clearTimeout(session.startupTimer)
        session.startupTimer = null
      }
      if (this.sessions.get(worktreeId) === session) {
        this.sessions.delete(worktreeId)
      }
      publish({ ...session.status, state: 'failed', message: error.message })
    })
    child.on('exit', (code, signal) => {
      if (this.sessions.get(worktreeId) === session) {
        this.sessions.delete(worktreeId)
      }
      if (session.startupTimer) {
        clearTimeout(session.startupTimer)
      }
      publish({
        state: session.stopping ? 'stopped' : 'failed',
        mode,
        message: session.stopping
          ? undefined
          : `Spring Boot exited (${signal ?? `code ${code ?? 'unknown'}`}).`
      })
    })
    session.startupTimer = setTimeout(() => {
      if (session.status.state === 'starting') {
        publish({
          ...session.status,
          state: 'failed',
          message: 'Spring Boot did not finish starting. Check the run output for details.'
        })
      }
    }, 120_000)
    return session.status
  }

  async stop(worktreeId: string): Promise<JavaRunStatus> {
    const session = this.sessions.get(worktreeId)
    if (!session) {
      return IDLE_STATUS
    }
    session.stopping = true
    if (session.startupTimer) {
      clearTimeout(session.startupTimer)
      session.startupTimer = null
    }
    session.status = { ...session.status, state: 'stopped', message: undefined }
    await signalProcessTree(session.child, 'SIGTERM')
    await waitForExit(session.child, 10_000)
    if (session.child.exitCode === null && session.child.signalCode === null) {
      await forceTerminateProcessTree(session.child)
      await waitForExit(session.child, 5_000)
    }
    this.sessions.delete(worktreeId)
    return session.status
  }

  /** Quit path: signal every detached process group before the app exits, without waiting. */
  terminateAllNow(): void {
    for (const session of this.sessions.values()) {
      session.stopping = true
      if (session.startupTimer) {
        clearTimeout(session.startupTimer)
        session.startupTimer = null
      }
      void signalProcessTree(session.child, 'SIGTERM')
    }
    this.sessions.clear()
  }
}
