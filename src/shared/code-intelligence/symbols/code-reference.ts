import type { IndexProgress } from '../index-status'
import type { CodeLocation } from './code-location'

export type ResolveReason = 'overload' | 'ambiguous' | 'unknown-receiver' | 'not-found' | 'indexing'

export type ResolveResult = {
  status: 'resolved' | 'candidates' | 'not-found' | 'indexing'
  targets: CodeLocation[]
  reason?: ResolveReason
  progress?: IndexProgress
}

export type ReferenceResult = {
  locations: CodeLocation[]
  truncated: boolean
}
