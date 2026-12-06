import type * as Monaco from 'monaco-editor'
import { useAppStore } from '@/store'
import { getRelativePathInsideRoot } from '@/lib/path'
import { detectLanguage } from '../../../../../shared/editor-language/editor-language-detect'

export type CodeIntelligenceWorkspaceContext = {
  worktreeId: string
  rootPath: string
  filePath: string
  relativePath: string
}

export function modelUriToFilePath(uri: Monaco.Uri): string {
  if (uri.scheme === 'file') {
    return uri.fsPath
  }
  const path = uri.path
  return /^\/[A-Za-z]:\//.test(path) ? path.slice(1) : path
}

export function workspaceContextForModel(uri: Monaco.Uri): CodeIntelligenceWorkspaceContext | null {
  const state = useAppStore.getState()
  const filePath = modelUriToFilePath(uri)
  const worktreeId =
    state.openFiles.find((file) => file.filePath === filePath)?.worktreeId ?? state.activeWorktreeId
  if (!worktreeId) {
    return null
  }
  const worktree = state.getKnownWorktreeById(worktreeId)
  if (!worktree?.path) {
    return null
  }
  return {
    worktreeId,
    rootPath: worktree.path,
    filePath,
    relativePath: getRelativePathInsideRoot(filePath, worktree.path) ?? filePath
  }
}

export function isDirtyFile(filePath: string): boolean {
  return useAppStore.getState().openFiles.some((file) => file.filePath === filePath && file.isDirty)
}

export function languageForFilePath(filePath: string): string {
  return detectLanguage(filePath)
}
