import { ipcRenderer } from 'electron'
import type {
  CodeIntelligenceApi,
  CodeIntelligenceFilePositionArgs,
  CodeIntelligenceStatusEvent,
  CodeIntelligenceWorkspaceArgs
} from './code-intelligence-api'
import type { CodeIntelligenceQueryPayload } from '../../../shared/code-intelligence/protocol/code-intelligence-protocol'

function request(args: CodeIntelligenceWorkspaceArgs, payload: CodeIntelligenceQueryPayload) {
  return ipcRenderer.invoke('codeIntelligence:request', {
    worktreeId: args.worktreeId,
    rootPath: args.rootPath,
    request: payload
  })
}

export const codeIntelligenceApi: CodeIntelligenceApi = {
  ensure: (args) => ipcRenderer.invoke('codeIntelligence:ensure', args),
  definition: (args: CodeIntelligenceFilePositionArgs) =>
    request(args, {
      type: 'definition',
      rootPath: args.rootPath,
      filePath: args.filePath,
      position: args.position,
      content: args.content
    }),
  references: (args) =>
    request(args, {
      type: 'references',
      rootPath: args.rootPath,
      filePath: args.filePath,
      position: args.position,
      content: args.content,
      includeDeclaration: args.includeDeclaration
    }),
  documentSymbols: (args) =>
    request(args, {
      type: 'documentSymbols',
      rootPath: args.rootPath,
      filePath: args.filePath,
      content: args.content
    }),
  workspaceSymbols: (args) =>
    request(args, {
      type: 'workspaceSymbols',
      rootPath: args.rootPath,
      query: args.query,
      limit: args.limit
    }),
  springBeans: (args) =>
    request(args, {
      type: 'springBeans',
      rootPath: args.rootPath,
      query: args.query,
      limit: args.limit
    }),
  springInjectionPoints: (args) =>
    request(args, {
      type: 'springInjectionPoints',
      rootPath: args.rootPath,
      beanKey: args.beanKey,
      limit: args.limit
    }),
  springBeanAt: (args) =>
    request(args, {
      type: 'springBeanAt',
      rootPath: args.rootPath,
      filePath: args.filePath,
      position: args.position,
      content: args.content
    }),
  getStatus: (args) => ipcRenderer.invoke('codeIntelligence:status', args),
  cancel: (args) => ipcRenderer.invoke('codeIntelligence:cancel', args),
  indexExternal: (args) => ipcRenderer.invoke('codeIntelligence:indexExternal', args),
  onStatus: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: CodeIntelligenceStatusEvent) =>
      callback(payload)
    ipcRenderer.on('codeIntelligence:status', listener)
    return () => ipcRenderer.removeListener('codeIntelligence:status', listener)
  }
}
