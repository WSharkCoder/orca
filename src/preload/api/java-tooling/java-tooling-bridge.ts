import { ipcRenderer } from 'electron'
import type {
  JavaRunLogEvent,
  JavaRunStatus
} from '../../../shared/java-tooling/run/java-run-configuration'
import type { JavaDebugEvent } from '../../../shared/java-tooling/debug/java-debug-protocol'
import type { JavaToolingApi } from '../../../shared/java-tooling/protocol/java-tooling-protocol'

export const javaToolingApi: JavaToolingApi = {
  resolveMaven: (args) => ipcRenderer.invoke('javaTooling:resolveMaven', args),
  mavenModel: (args) => ipcRenderer.invoke('javaTooling:mavenModel', args),
  getMavenSettings: (args) => ipcRenderer.invoke('javaTooling:getMavenSettings', args),
  saveMavenSettings: (args) => ipcRenderer.invoke('javaTooling:saveMavenSettings', args),
  runMavenGoal: (args) => ipcRenderer.invoke('javaTooling:runMavenGoal', args),
  getEnvironment: (args) => ipcRenderer.invoke('javaTooling:getEnvironment', args),
  discoverRuntimes: (args) => ipcRenderer.invoke('javaTooling:discoverRuntimes', args),
  getRunConfiguration: (args) => ipcRenderer.invoke('javaTooling:getRunConfiguration', args),
  saveRunConfiguration: (args) => ipcRenderer.invoke('javaTooling:saveRunConfiguration', args),
  startRun: (args) => ipcRenderer.invoke('javaTooling:startRun', args),
  stopRun: (args) => ipcRenderer.invoke('javaTooling:stopRun', args),
  runStatus: (args) => ipcRenderer.invoke('javaTooling:runStatus', args),
  onRunLog: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: JavaRunLogEvent): void =>
      callback(payload)
    ipcRenderer.on('javaTooling:runLog', listener)
    return () => ipcRenderer.removeListener('javaTooling:runLog', listener)
  },
  onRunStatus: (callback) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: { worktreeId: string; status: JavaRunStatus }
    ): void => callback(payload)
    ipcRenderer.on('javaTooling:runStatus', listener)
    return () => ipcRenderer.removeListener('javaTooling:runStatus', listener)
  },
  debugCommand: (args) => ipcRenderer.invoke('javaTooling:debugCommand', args),
  onDebugEvent: (callback) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      payload: { worktreeId: string; event: JavaDebugEvent }
    ): void => callback(payload)
    ipcRenderer.on('javaTooling:debugEvent', listener)
    return () => ipcRenderer.removeListener('javaTooling:debugEvent', listener)
  }
}
