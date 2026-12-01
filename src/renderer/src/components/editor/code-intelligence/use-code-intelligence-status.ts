import { useEffect } from 'react'
import { useAppStore } from '@/store'

export function useCodeIntelligenceStatus(): void {
  const activeWorktreeId = useAppStore((state) => state.activeWorktreeId)
  useEffect(() => {
    const unsubscribe = window.api.codeIntelligence.onStatus((event) => {
      useAppStore.getState().setCodeIntelligenceStatus(event.worktreeId, event.status)
    })
    return unsubscribe
  }, [])
  useEffect(() => {
    if (!activeWorktreeId) {
      return
    }
    let cancelled = false
    void window.api.codeIntelligence.getStatus({ worktreeId: activeWorktreeId }).then((status) => {
      if (!cancelled && status) {
        useAppStore.getState().setCodeIntelligenceStatus(activeWorktreeId, status)
      }
    })
    return () => {
      cancelled = true
    }
  }, [activeWorktreeId])
}
