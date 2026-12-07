import type { ChildProcess } from 'node:child_process'
import { spawnProcess } from '@orca/process-host'
import { signalProcessTree } from '@orca/process-host/process-tree-termination'
import type {
  JavaBreakpoint,
  JavaDebugEvent,
  JavaDebugFrame,
  JavaDebugThread,
  JavaDebugVariable,
  JavaStepKind
} from '../../../shared/java-tooling/debug/java-debug-protocol'
import type { JavaDebugCommandResult } from '../../../shared/java-tooling/protocol/java-tooling-protocol'
import { ensureDebugBridgeClasses, javaExecutable } from './java-debug-bridge'
import { parseFrames, parseThreads, parseVariables, unescape } from './java-debug-line-parse'

type Pending = {
  resolve: (result: JavaDebugCommandResult) => void
  reject: (error: Error) => void
  timer: ReturnType<typeof setTimeout>
}

type DebugCallbacks = {
  onEvent: (event: JavaDebugEvent) => void
}

/** A line-protocol client for the JavaDebugBridge JDI helper. */
export class JavaDebugSession {
  private readonly pending = new Map<number, Pending>()
  private nextRequestId = 1
  private buffer = ''
  private disposed = false

  private constructor(
    private readonly child: ChildProcess,
    private readonly callbacks: DebugCallbacks
  ) {
    child.stdout?.on('data', (chunk: Buffer | string) => this.onData(chunk.toString()))
    child.stderr?.on('data', () => {
      // The bridge reports actionable failures on stdout; stderr is diagnostic noise.
    })
    child.on('exit', () => {
      this.disposed = true
      for (const [id, pending] of this.pending) {
        clearTimeout(pending.timer)
        pending.reject(new Error('Java debug session ended.'))
        this.pending.delete(id)
      }
      callbacks.onEvent({ type: 'disconnected' })
    })
  }

  static async attach(
    host: string,
    port: number,
    callbacks: DebugCallbacks,
    javaHome?: string
  ): Promise<JavaDebugSession> {
    const classes = await ensureDebugBridgeClasses(javaHome)
    const child = spawnProcess({
      program: javaExecutable(javaHome),
      args: ['-cp', classes, 'JavaDebugBridge', host, String(port)],
      stdio: ['pipe', 'pipe', 'pipe'],
      detached: process.platform !== 'win32'
    })
    return new JavaDebugSession(child, callbacks)
  }

  async setBreakpoints(breakpoints: readonly JavaBreakpoint[]): Promise<void> {
    const enabled = breakpoints.filter((breakpoint) => breakpoint.enabled)
    const lineEntries = enabled
      .filter((breakpoint) => (breakpoint.kind ?? 'line') === 'line')
      .map((breakpoint) => `${breakpoint.sourceName}:${breakpoint.line}`)
    const methodEntries = enabled.filter(
      (breakpoint) => breakpoint.kind === 'method' && breakpoint.methodName
    )
    const methods = methodEntries
      .filter((breakpoint) => breakpoint.className)
      .map((breakpoint) => `${breakpoint.className}:${breakpoint.methodName}`)
      .join(',')
    // Top-level Kotlin/Groovy functions have no class to filter on; a line at the declaration still stops at entry.
    for (const breakpoint of methodEntries) {
      if (!breakpoint.className) {
        lineEntries.push(`${breakpoint.sourceName}:${breakpoint.line}`)
      }
    }
    const exception = enabled.find((breakpoint) => breakpoint.kind === 'exception')
    const exceptionFlags = exception
      ? `${exception.caught === false ? '0' : '1'}:${exception.uncaught === false ? '0' : '1'}`
      : ''
    await this.send('SET_BREAKPOINTS', [lineEntries.join(',')])
    await this.send('SET_METHOD_BREAKPOINTS', [methods])
    await this.send('SET_EXCEPTION_BREAKPOINTS', [exceptionFlags])
  }

  async resume(): Promise<void> {
    await this.send('RESUME')
  }

  async step(kind: JavaStepKind, threadId: number): Promise<void> {
    await this.send('STEP', [kind.toUpperCase(), String(threadId)])
  }

  async pause(): Promise<void> {
    await this.send('PAUSE')
  }

  async setMuted(muted: boolean): Promise<void> {
    await this.send('MUTE_BREAKPOINTS', [muted ? 'true' : 'false'])
  }

  async dropFrame(threadId: number, frameIndex: number): Promise<void> {
    await this.send('DROP_FRAME', [String(threadId), String(frameIndex)])
  }

  async evaluate(
    threadId: number,
    frameIndex: number,
    expression: string
  ): Promise<{ value: string; typeName: string }> {
    const encoded = Buffer.from(expression, 'utf8').toString('base64')
    return (await this.send('EVALUATE', [String(threadId), String(frameIndex), encoded])).evaluated!
  }

  async redefineClasses(entries: readonly { className: string; bytes: Buffer }[]): Promise<number> {
    if (entries.length === 0) {
      return 0
    }
    const payload = entries
      .map((entry) => `${entry.className}:${entry.bytes.toString('base64')}`)
      .join(',')
    return (await this.send('REDEFINE', [payload], 60_000)).redefined ?? 0
  }

  async threads(): Promise<JavaDebugThread[]> {
    return (await this.send('THREADS')).threads ?? []
  }

  async frames(threadId: number): Promise<JavaDebugFrame[]> {
    return (await this.send('FRAMES', [String(threadId)])).frames ?? []
  }

  async variables(threadId: number, frameIndex: number): Promise<JavaDebugVariable[]> {
    return (await this.send('VARIABLES', [String(threadId), String(frameIndex)])).variables ?? []
  }

  async disconnect(): Promise<void> {
    if (this.disposed) {
      return
    }
    try {
      await this.send('DISCONNECT')
    } catch {
      // The target can disappear while the UI is closing.
    }
    this.disposed = true
    await signalProcessTree(this.child, 'SIGTERM')
  }

  /** Quit path: signal the bridge's process group synchronously before the app exits. */
  terminateNow(): void {
    if (this.disposed) {
      return
    }
    this.disposed = true
    void signalProcessTree(this.child, 'SIGTERM')
  }

  private send(
    command: string,
    args: readonly string[] = [],
    timeoutMs = 15_000
  ): Promise<JavaDebugCommandResult> {
    if (this.disposed) {
      return Promise.reject(new Error('Java debug session is not running.'))
    }
    const id = this.nextRequestId++
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`Java debug command timed out: ${command}`))
      }, timeoutMs)
      this.pending.set(id, { resolve, reject, timer })
      this.child.stdin?.write(`${id}\t${command}${args.length ? `\t${args.join('\t')}` : ''}\n`)
    })
  }

  private onData(chunk: string): void {
    this.buffer += chunk
    while (true) {
      const newline = this.buffer.indexOf('\n')
      if (newline === -1) {
        return
      }
      const line = this.buffer.slice(0, newline).replace(/\r$/, '')
      this.buffer = this.buffer.slice(newline + 1)
      if (line) {
        this.handleLine(line)
      }
    }
  }

  private handleLine(line: string): void {
    const parts = line.split('\t')
    if (parts[0] === '0') {
      this.handleEvent(parts)
      return
    }
    const id = Number(parts[0])
    const pending = this.pending.get(id)
    if (!pending) {
      return
    }
    this.pending.delete(id)
    clearTimeout(pending.timer)
    if (parts[1] === 'ERROR') {
      pending.reject(new Error(unescape(parts[2] ?? 'Java debug command failed')))
      return
    }
    if (parts[1] === 'THREADS') {
      pending.resolve({ threads: parseThreads(parts[2] ?? '') })
    } else if (parts[1] === 'FRAMES') {
      pending.resolve({ frames: parseFrames(parts[2] ?? '') })
    } else if (parts[1] === 'VARIABLES') {
      pending.resolve({ variables: parseVariables(parts[2] ?? '') })
    } else if (parts[1] === 'EVALUATED') {
      pending.resolve({
        evaluated: {
          typeName: unescape(parts[2] ?? ''),
          value: unescape(parts[3] ?? '')
        }
      })
    } else if (parts[1] === 'REDEFINED') {
      const [applied, failed] = (parts[2] ?? '').split(':')
      pending.resolve({
        redefined: Number(applied) || 0,
        redefinedFailed: Number(failed) || 0
      })
    } else {
      pending.resolve({})
    }
  }

  private handleEvent(parts: string[]): void {
    if (parts[1] !== 'EVENT') {
      return
    }
    if (parts[2] === 'DISCONNECTED') {
      this.callbacks.onEvent({ type: 'disconnected' })
      return
    }
    if (parts[2] === 'PAUSED') {
      return
    }
    if (
      parts[2] !== 'BREAKPOINT' &&
      parts[2] !== 'STEP' &&
      parts[2] !== 'PAUSE' &&
      parts[2] !== 'FRAME' &&
      parts[2] !== 'METHOD' &&
      parts[2] !== 'EXCEPTION'
    ) {
      return
    }
    this.callbacks.onEvent({
      type: 'location',
      kind:
        parts[2] === 'BREAKPOINT'
          ? 'breakpoint'
          : parts[2] === 'PAUSE'
            ? 'pause'
            : parts[2] === 'FRAME'
              ? 'frame'
              : parts[2] === 'METHOD'
                ? 'method'
                : parts[2] === 'EXCEPTION'
                  ? 'exception'
                  : 'step',
      location: {
        threadId: Number(parts[3]),
        sourceName: unescape(parts[4] ?? ''),
        line: Number(parts[5]),
        className: unescape(parts[6] ?? ''),
        methodName: unescape(parts[7] ?? '')
      }
    })
  }
}
