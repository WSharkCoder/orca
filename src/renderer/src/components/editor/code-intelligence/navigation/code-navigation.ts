import type { CodeLocation } from '../../../../../../shared/code-intelligence/symbols/code-location'
import type { CodeSymbolKind } from '../../../../../../shared/code-intelligence/symbols/code-symbol'
import { useAppStore } from '@/store'
import { openCodeLocation, type CodeNavigationWorkspace } from './open-code-location'

export type CodeNavigationItem = {
  id: string
  label: string
  detail: string
  kind?: CodeSymbolKind
  location: CodeLocation
}

export function showCodeNavigation(
  title: string,
  items: CodeNavigationItem[],
  workspace?: CodeNavigationWorkspace
): void {
  if (items.length === 0) {
    return
  }
  if (items.length === 1) {
    openCodeLocation(items[0]!.location, workspace)
    return
  }
  useAppStore.getState().openModal('code-navigation', { title, items, workspace })
}
