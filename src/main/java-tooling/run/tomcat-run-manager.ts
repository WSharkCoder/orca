import path from 'node:path'
import type { ChildProcess } from 'node:child_process'
import { mkdir, rm } from 'node:fs/promises'
import { spawnProcess } from '@orca/process-host'
import {
  signalProcessTree,
  forceTerminateProcessTree
} from '@orca/process-host/process-tree-termination'
import type { MavenProjectModel } from '../../../shared/java-tooling/maven/maven-project-model'
import type {
  JavaRunConfiguration,
  JavaRunLogEvent,
  JavaRunLogSource,
  JavaRunMode,
  JavaRunStatus
} from '../../../shared/java-tooling/run/java-run-configuration'
import {
  packageMavenArtifacts,
  resolveMavenProgram,
  type MavenCommandSettings
} from '../maven/maven-process'
import { prepareTomcatBase } from './tomcat-base'
import { createTomcatLogTail, type TomcatLogTail } from './tomcat-log-tail'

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
  logTail: TomcatLogTail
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

function statusFor(config: JavaRunConfiguration, mode: JavaRunMode): JavaRunStatus {
  return {
    state: 'starting',
    mode,
    url: `http://localhost:${config.httpPort}${config.contextPath === '/' ? '/' : config.contextPath}`,
    debugPort: mode === 'debug' ? config.debugPort : undefined
  }
}

function debugAgent(port: number): string {
  return `-agentlib:jdwp=transport=dt_socket,server=y,suspend=y,address=127.0.0.1:${port}`
}

export class TomcatRunManager {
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
    config: JavaRunConfiguration,
    model: MavenProjectModel,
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
        throw new Error('A Tomcat run is already active for this workspace.')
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
    const emitLog = (
      stream: JavaRunLogEvent['stream'],
      text: string,
      source: JavaRunLogSource = 'server'
    ): void => {
      callbacks.onLog({ worktreeId, stream, source, text })
    }

    publish({ state: 'building', mode, message: 'Building WAR with Maven…' })
    const program = await resolveMavenProgram(rootPath, mavenSettings)
    const build = await packageMavenArtifacts(program, model.pomPath, mavenSettings)
    if (build.code !== 0) {
      const failed: JavaRunStatus = {
        state: 'failed',
        mode,
        message: build.stderr.trim() || build.stdout.trim() || 'Maven build failed.'
      }
      publish(failed)
      return failed
    }

    const prepared = await prepareTomcatBase(worktreeId, config, model)
    await rm(path.join(prepared.base, 'logs'), { recursive: true, force: true })
    await mkdir(path.join(prepared.base, 'logs'), { recursive: true })
    const javaOpts = [
      process.env.JAVA_OPTS ?? '',
      config.vmOptions,
      mode === 'debug' ? debugAgent(config.debugPort) : ''
    ]
      .filter((value) => value.trim().length > 0)
      .join(' ')
    const scriptPath = path.join(
      prepared.home,
      'bin',
      process.platform === 'win32' ? 'catalina.bat' : 'catalina.sh'
    )
    const jdkHome = config.jdkHome?.trim()
    const environment = {
      ...process.env,
      ...config.environmentVariables,
      ...(jdkHome ? { JAVA_HOME: jdkHome, JRE_HOME: jdkHome } : {}),
      CATALINA_HOME: prepared.home,
      CATALINA_BASE: prepared.base,
      CATALINA_TMPDIR: path.join(prepared.base, 'temp'),
      JAVA_OPTS: javaOpts
    }
    const child = spawnProcess({
      // SDKMAN-style installs may drop the exec bit; /bin/sh reads the script regardless.
      program: process.platform === 'win32' ? scriptPath : '/bin/sh',
      args: process.platform === 'win32' ? ['run'] : [scriptPath, 'run'],
      cwd: prepared.home,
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
      environment: environmentSnapshot,
      logTail: createTomcatLogTail(path.join(prepared.base, 'logs'), (text, source) =>
        emitLog('stdout', text, source)
      )
    }
    this.sessions.set(worktreeId, session)
    publish(session.status)
    emitLog('status', `Deployed ${path.basename(prepared.warPath)} to ${session.status.url}`)
    void session.logTail.read()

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
        emitLog(stream, text)
        void session.logTail.read()
        if (
          /Server startup in|Tomcat started on port|org\.apache\.catalina\.startup\.Catalina\.start/.test(
            text
          )
        ) {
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
      const state = session.stopping ? 'stopped' : 'failed'
      publish({
        state,
        mode,
        message: session.stopping
          ? undefined
          : `Tomcat exited (${signal ?? `code ${code ?? 'unknown'}`}).`
      })
    })
    session.startupTimer = setTimeout(() => {
      if (session.status.state === 'starting') {
        publish({
          ...session.status,
          state: 'failed',
          message: 'Tomcat did not finish starting. Check the run output for details.'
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
