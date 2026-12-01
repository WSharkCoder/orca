import { useEffect } from 'react'
import type { IDisposable } from 'monaco-editor'
import { registerCodeIntelligenceProviders } from './register-code-intelligence-providers'

async function loadMonacoSetup() {
  return import('@/lib/editor/monaco/monaco-setup')
}

export function useCodeIntelligenceMonaco(): void {
  useEffect(() => {
    let disposed = false
    let registration: IDisposable | null = null
    void loadMonacoSetup().then(({ monaco }) => {
      if (disposed) {
        return
      }
      registration = registerCodeIntelligenceProviders(monaco)
    })
    return () => {
      disposed = true
      registration?.dispose()
    }
  }, [])
}
