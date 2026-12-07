import type {
  JavaDebugFrame,
  JavaDebugThread,
  JavaDebugThreadStatus,
  JavaDebugVariable
} from '../../../shared/java-tooling/debug/java-debug-protocol'

function threadStatus(value: string | undefined): JavaDebugThreadStatus {
  switch (value) {
    case 'MONITOR':
    case 'NOT_STARTED':
    case 'RUNNING':
    case 'SLEEPING':
    case 'WAIT':
    case 'ZOMBIE':
      return value
    case undefined:
    default:
      return 'UNKNOWN'
  }
}

export function unescape(value: string): string {
  return value
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\\\/g, '\\')
}

export function parseThreads(payload: string): JavaDebugThread[] {
  return payload
    .split(',')
    .filter(Boolean)
    .map((row) => {
      const [id, name, suspended, status, ...groupParts] = row.split(':')
      return {
        id: Number(id),
        name: unescape(name ?? ''),
        suspended: suspended === '1',
        status: threadStatus(status),
        groupName: groupParts.length > 0 ? unescape(groupParts.join(':')) : undefined
      }
    })
}

export function parseFrames(payload: string): JavaDebugFrame[] {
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

export function parseVariables(payload: string): JavaDebugVariable[] {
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
