import type { CodeIntelligenceApi } from '../../../../../preload/api/code-intelligence/code-intelligence-api'
import type { IndexStatus } from '../../../../../shared/code-intelligence/index-status'
import { translate } from '@/i18n/i18n'

const UNSUPPORTED_STATUS: IndexStatus = {
  phase: 'unsupported',
  indexedFiles: 0,
  totalFiles: 0,
  revision: 0,
  message: translate(
    'codeIntelligence.webUnsupported',
    'Code intelligence is not available in the web client.'
  )
}

export function createWebCodeIntelligenceApi(): CodeIntelligenceApi {
  return {
    ensure: () => Promise.resolve(UNSUPPORTED_STATUS),
    definition: () =>
      Promise.resolve({ type: 'definition', result: { status: 'not-found', targets: [] } }),
    references: () =>
      Promise.resolve({
        type: 'references',
        result: { locations: [], truncated: false }
      }),
    documentSymbols: (args) =>
      Promise.resolve({
        type: 'documentSymbols',
        result: { filePath: args.filePath, symbols: [] }
      }),
    workspaceSymbols: () => Promise.resolve({ type: 'workspaceSymbols', result: [] }),
    springBeans: () =>
      Promise.resolve({
        type: 'springBeans',
        result: { beans: [], total: 0, truncated: false }
      }),
    springInjectionPoints: () =>
      Promise.resolve({
        type: 'springInjectionPoints',
        result: { injectionPoints: [], total: 0, truncated: false }
      }),
    springBeanAt: () => Promise.resolve({ type: 'springBeanAt', result: { matches: [] } }),
    getStatus: () => Promise.resolve(UNSUPPORTED_STATUS),
    cancel: () => Promise.resolve(),
    indexExternal: () => Promise.resolve(0),
    onStatus: () => () => {}
  }
}
