import type { CodeLocation } from '../../../../../../shared/code-intelligence/symbols/code-location'
import { detectLanguage } from '../../../../../../shared/editor-language/editor-language-detect'
import { getRelativePathInsideRoot } from '@/lib/path'
import { useAppStore } from '@/store'
import { scheduleEditorLineReveal } from '@/store/slices/editor/focus/editor-focus-reveal'

export type CodeNavigationWorkspace = {
  worktreeId: string
  rootPath: string
}

export function openCodeLocation(
  location: CodeLocation,
  workspace?: CodeNavigationWorkspace
): void {
  const state = useAppStore.getState()
  const worktreeId = workspace?.worktreeId ?? location.worktreeId ?? state.activeWorktreeId
  if (!worktreeId) {
    return
  }
  const worktree = state.getKnownWorktreeById(worktreeId)
  const rootPath = workspace?.rootPath ?? worktree?.path
  if (!rootPath) {
    return
  }
  const fileId = state.openFile(
    {
      filePath: location.filePath,
      relativePath: getRelativePathInsideRoot(location.filePath, rootPath) ?? location.filePath,
      worktreeId,
      language: detectLanguage(location.filePath),
      mode: 'edit'
    },
    { focusEditor: true }
  )
  scheduleEditorLineReveal(
    useAppStore.getState,
    location.filePath,
    location.range.startLine,
    location.range.startColumn,
    fileId
  )
}
