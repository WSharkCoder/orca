export type IndexPhase =
  | 'idle'
  | 'scanning'
  | 'indexing'
  | 'ready'
  | 'partial'
  | 'error'
  | 'unsupported'

export type IndexStatus = {
  phase: IndexPhase
  indexedFiles: number
  totalFiles: number
  revision: number
  message?: string
}

export type IndexProgress = Pick<IndexStatus, 'indexedFiles' | 'totalFiles'>
