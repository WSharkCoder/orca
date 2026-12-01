import type { StateCreator } from 'zustand'
import type { IndexStatus } from '../../../../../shared/code-intelligence/index-status'
import type { AppState } from '../../types'

export type CodeIntelligenceSlice = {
  codeIntelligenceStatusByWorktree: Record<string, IndexStatus>
  setCodeIntelligenceStatus: (worktreeId: string, status: IndexStatus) => void
}

export const createCodeIntelligenceSlice: StateCreator<AppState, [], [], CodeIntelligenceSlice> = (
  set
) => ({
  codeIntelligenceStatusByWorktree: {},
  setCodeIntelligenceStatus: (worktreeId, status) =>
    set((state) => ({
      codeIntelligenceStatusByWorktree: {
        ...state.codeIntelligenceStatusByWorktree,
        [worktreeId]: status
      }
    }))
})
