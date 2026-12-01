import { lazy, Suspense } from 'react'
import type { LazyModalId } from '../../lazy-modal-mount-state'
import { WorktreeJumpPalette } from '../../components/worktree-jump/worktree-jump-palette-preload'
import { ModalBoundary } from './app-root-surface-boundaries'

const QuickOpen = lazy(() => import('../../components/file-actions/quick-open/QuickOpen'))
const CodeNavigationDialog = lazy(
  () => import('../../components/editor/code-intelligence/navigation/CodeNavigationDialog')
)
const CodeSymbolPickerDialog = lazy(
  () =>
    import('../../components/editor/code-intelligence/code-symbol-picker/CodeSymbolPickerDialog')
)

export function AppPaletteModalSurfaces({
  activeModal,
  mountedLazyModalIds
}: {
  activeModal: string
  mountedLazyModalIds: ReadonlySet<LazyModalId>
}): React.JSX.Element | null {
  return (
    <Suspense fallback={null}>
      {mountedLazyModalIds.has('quick-open') ? (
        <ModalBoundary boundaryId="modal.quick-open" resetKey={activeModal === 'quick-open'}>
          <QuickOpen />
        </ModalBoundary>
      ) : null}
      {mountedLazyModalIds.has('code-navigation') ? (
        <ModalBoundary
          boundaryId="modal.code-navigation"
          resetKey={activeModal === 'code-navigation'}
        >
          <CodeNavigationDialog />
        </ModalBoundary>
      ) : null}
      {mountedLazyModalIds.has('code-symbol-picker') ? (
        <ModalBoundary
          boundaryId="modal.code-symbol-picker"
          resetKey={activeModal === 'code-symbol-picker'}
        >
          <CodeSymbolPickerDialog />
        </ModalBoundary>
      ) : null}
      {mountedLazyModalIds.has('worktree-palette') ? (
        <ModalBoundary
          boundaryId="modal.worktree-palette"
          resetKey={activeModal === 'worktree-palette'}
        >
          <WorktreeJumpPalette />
        </ModalBoundary>
      ) : null}
    </Suspense>
  )
}
