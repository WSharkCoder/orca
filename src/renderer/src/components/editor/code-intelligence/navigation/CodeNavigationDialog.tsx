import { useAppStore } from '@/store'
import { CommandDialog, CommandEmpty, CommandItem, CommandList } from '@/components/ui/command'
import { useTranslate } from '@/i18n/use-translate'
import { openCodeLocation, type CodeNavigationWorkspace } from './open-code-location'
import type { CodeNavigationItem } from './code-navigation'

type CodeNavigationModalData = {
  title?: string
  items?: CodeNavigationItem[]
  workspace?: CodeNavigationWorkspace
}

export default function CodeNavigationDialog(): React.JSX.Element | null {
  const t = useTranslate()
  const active = useAppStore((state) => state.activeModal === 'code-navigation')
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: modalData is written only by showCodeNavigation with this shape.
  const modalData = useAppStore((state) => state.modalData) as CodeNavigationModalData
  const closeModal = useAppStore((state) => state.closeModal)
  if (!active) {
    return null
  }
  const items = modalData.items ?? []
  return (
    <CommandDialog
      open
      onOpenChange={(open) => {
        if (!open) {
          closeModal()
        }
      }}
      title={modalData.title ?? t('codeIntelligence.navigation.title', 'Go to')}
      description={t(
        'codeIntelligence.navigation.description',
        'Choose a definition or usage to open.'
      )}
      shouldFilter={false}
    >
      <CommandList>
        <CommandEmpty>{t('codeIntelligence.navigation.empty', 'No results found.')}</CommandEmpty>
        {items.map((item) => (
          <CommandItem
            key={item.id}
            value={item.id}
            onSelect={() => {
              closeModal()
              openCodeLocation(item.location, modalData.workspace)
            }}
          >
            <div className="flex min-w-0 flex-col">
              <span className="truncate text-sm">{item.label}</span>
              <span className="truncate text-xs text-muted-foreground">{item.detail}</span>
            </div>
          </CommandItem>
        ))}
      </CommandList>
    </CommandDialog>
  )
}
