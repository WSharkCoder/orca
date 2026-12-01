import { useDeferredValue, useEffect, useState } from 'react'
import type { CodeSymbol } from '../../../../../../shared/code-intelligence/symbols/code-symbol'
import { useAppStore } from '@/store'
import { useTranslate } from '@/i18n/use-translate'
import {
  CommandDialog,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList
} from '@/components/ui/command'
import { Loader2 } from 'lucide-react'
import { openCodeLocation } from '../navigation/open-code-location'

function fileName(filePath: string): string {
  return filePath.split(/[\\/]/).at(-1) ?? filePath
}

export default function CodeSymbolPickerDialog(): React.JSX.Element | null {
  const t = useTranslate()
  const active = useAppStore((state) => state.activeModal === 'code-symbol-picker')
  const closeModal = useAppStore((state) => state.closeModal)
  const activeWorktreeId = useAppStore((state) => state.activeWorktreeId)
  const worktree = useAppStore((state) =>
    activeWorktreeId ? state.getKnownWorktreeById(activeWorktreeId) : null
  )
  const [query, setQuery] = useState('')
  const deferredQuery = useDeferredValue(query)
  const [results, setResults] = useState<CodeSymbol[]>([])
  const [loading, setLoading] = useState(false)
  const rootPath = worktree?.path ?? ''

  useEffect(() => {
    if (!active || !activeWorktreeId || !rootPath) {
      return
    }
    void window.api.codeIntelligence.ensure({ worktreeId: activeWorktreeId, rootPath })
  }, [active, activeWorktreeId, rootPath])

  useEffect(() => {
    if (!active || !activeWorktreeId || !rootPath) {
      return
    }
    let cancelled = false
    setLoading(true)
    const timer = window.setTimeout(() => {
      void window.api.codeIntelligence
        .workspaceSymbols({
          worktreeId: activeWorktreeId,
          rootPath,
          query: deferredQuery,
          limit: 200
        })
        .then((result) => {
          if (!cancelled && result.type === 'workspaceSymbols') {
            setResults(result.result)
          }
        })
        .finally(() => {
          if (!cancelled) {
            setLoading(false)
          }
        })
    }, 120)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [active, activeWorktreeId, rootPath, deferredQuery])

  if (!active) {
    return null
  }
  const workspace =
    activeWorktreeId && rootPath ? { worktreeId: activeWorktreeId, rootPath } : undefined
  return (
    <CommandDialog
      open
      onOpenChange={(open) => {
        if (!open) {
          closeModal()
        }
      }}
      title={t('codeIntelligence.symbolPicker.title', 'Go to Symbol')}
      description={t(
        'codeIntelligence.symbolPicker.description',
        'Search classes, methods, and fields in this workspace.'
      )}
      shouldFilter={false}
      commandProps={{ onValueChange: setQuery }}
    >
      <CommandInput
        placeholder={t(
          'codeIntelligence.symbolPicker.placeholder',
          'Search Java, Kotlin, or Groovy symbols...'
        )}
        trailing={
          loading ? <Loader2 className="size-4 animate-spin text-muted-foreground" /> : null
        }
      />
      <CommandList>
        <CommandEmpty>{t('codeIntelligence.symbolPicker.empty', 'No symbols found.')}</CommandEmpty>
        {results.map((symbol) => (
          <CommandItem
            key={symbol.id}
            value={symbol.id}
            onSelect={() => {
              if (!symbol.filePath) {
                return
              }
              closeModal()
              openCodeLocation(
                { filePath: symbol.filePath, range: symbol.nameRange, kind: symbol.kind },
                workspace
              )
            }}
          >
            <div className="flex min-w-0 flex-1 items-center justify-between gap-3">
              <span className="flex min-w-0 items-center gap-2">
                <span className="shrink-0 text-2xs text-muted-foreground">{symbol.kind}</span>
                <span className="truncate text-sm">{symbol.name}</span>
                {symbol.detail ? (
                  <span className="truncate text-2xs text-muted-foreground">{symbol.detail}</span>
                ) : null}
              </span>
              <span className="shrink-0 text-2xs text-muted-foreground">
                {symbol.filePath
                  ? `${fileName(symbol.filePath)}:${symbol.nameRange.startLine}`
                  : ''}
              </span>
            </div>
          </CommandItem>
        ))}
      </CommandList>
    </CommandDialog>
  )
}
