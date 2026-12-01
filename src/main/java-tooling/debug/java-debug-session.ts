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

type Pending = {
  resolve: (result: JavaDebugCommandResult) => void
  reject: (error: Error) => void
  timer: ReturnType<typeof setTimeout>
}

type DebugCallbacks = {
  onEvent: (event: JavaDebugEvent) => void
}

function unescape(value: string): string {
  return value
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\\\/g, '\\')
}

function parseThreads(payload: string): JavaDebugThread[] {
  return payload
    .split(',')
    .filter(Boolean)
    .map((row) => {
      const [id, name, suspended] = row.split(':')
      return {
        id: Number(id),
        name: unescape(name ?? ''),
        suspended: suspended === '1'
      }
    })
}

function parseFrames(payload: string): JavaDebugFrame[] {
  return payload
    .split(',')
    .filter(Boolean)
    .map((row) => {
      const [index, className, methodName, sourceName, line] = row.split(':')
      return {
        index: Number(index),
        className: unescape(className ?? ''),
        methodName: unescape(methodName ?? ''),
        sourceName: unescape(sourceName ?? ''),
        line: Number(line)
      }
    })
}

function parseVariables(payload: string): JavaDebugVariable[] {
  return payload
    .split(',')
    .filter(Boolean)
    .map((row) => {
      const [name, typeName, value] = row.split(':')
      return {
        name: unescape(name ?? ''),
        typeName: unescape(typeName ?? ''),
        value: unescape(value ?? '')
      }
    })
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
    callbacks: DebugCallbacks
  ): Promise<JavaDebugSession> {
    const classes = await ensureDebugBridgeClasses()
    const child = spawnProcess({
      program: javaExecutable(),
      args: ['-cp', classes, 'JavaDebugBridge', host, String(port)],
      stdio: ['pipe', 'pipe', 'pipe'],
      detached: process.platform !== 'win32'
    })
    return new JavaDebugSession(child, callbacks)
  }

  async setBreakpoints(breakpoints: readonly JavaBreakpoint[]): Promise<void> {
    const encoded = breakpoints
      .filter((breakpoint) => breakpoint.enabled)
      .map((breakpoint) => `${breakpoint.sourceName}:${breakpoint.line}`)
      .join(',')
    await this.send('SET_BREAKPOINTS', [encoded])
  }

  async resume(): Promise<void> {
    await this.send('RESUME')
  }

  async step(kind: JavaStepKind, threadId: number): Promise<void> {
    await this.send('STEP', [kind.toUpperCase(), String(threadId)])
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

  private send(command: string, args: readonly string[] = []): Promise<JavaDebugCommandResult> {
    if (this.disposed) {
      return Promise.reject(new Error('Java debug session is not running.'))
    }
    const id = this.nextRequestId++
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error(`Java debug command timed out: ${command}`))
      }, 15_000)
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
    if (parts[2] !== 'BREAKPOINT' && parts[2] !== 'STEP') {
      return
    }
    this.callbacks.onEvent({
      type: 'location',
      kind: parts[2] === 'BREAKPOINT' ? 'breakpoint' : 'step',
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
