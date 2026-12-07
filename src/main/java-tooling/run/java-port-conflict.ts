import { createServer } from 'node:net'
import type { JavaRunMode } from '../../../shared/java-tooling/run/java-run-configuration'

function canBind(port: number, host: string): Promise<boolean> {
  return new Promise((resolve) => {
    const server = createServer()
    server.unref()
    server.once('error', () => resolve(false))
    server.listen(port, host, () => {
      server.close(() => resolve(true))
    })
  })
}

async function portAvailable(port: number): Promise<boolean> {
  return (await canBind(port, '0.0.0.0')) && (await canBind(port, '127.0.0.1'))
}

export async function findJavaPortConflict(args: {
  httpPort: number
  debugPort: number
  mode: JavaRunMode
}): Promise<string | null> {
  if (args.mode === 'debug' && args.httpPort === args.debugPort) {
    return `HTTP port and debug port must be different (${args.httpPort}).`
  }
  if (!(await portAvailable(args.httpPort))) {
    return `HTTP port ${args.httpPort} is already in use.`
  }
  if (args.mode === 'debug' && !(await portAvailable(args.debugPort))) {
    return `Debug port ${args.debugPort} is already in use.`
  }
  return null
}
