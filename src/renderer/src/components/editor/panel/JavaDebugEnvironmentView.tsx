import { useState } from 'react'
import { Search } from 'lucide-react'
import { IdeaIcon } from '@/components/icons/IdeaIcon'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'

export function JavaDebugEnvironmentView({
  environment,
  onCopy
}: {
  environment: Record<string, string>
  onCopy: (text: string, label: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [filter, setFilter] = useState('')
  const rows = Object.entries(environment).sort(([left], [right]) => left.localeCompare(right))
  const filtered = rows.filter(([key, value]) =>
    `${key}=${value}`.toLowerCase().includes(filter.toLowerCase())
  )

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-7 shrink-0 items-center gap-2 border-b border-border/60 px-2">
        <Search className="size-3 text-muted-foreground" />
        <input
          className="h-5 min-w-0 flex-1 bg-transparent text-[10px] text-foreground outline-none placeholder:text-muted-foreground"
          value={filter}
          placeholder={t('javaTooling.debug.filterEnvironment', 'Filter environment variables')}
          onChange={(event) => setFilter(event.target.value)}
        />
        <Button
          size="xs"
          variant="ghost"
          disabled={rows.length === 0}
          onClick={() =>
            onCopy(
              rows.map(([key, value]) => `${key}=${value}`).join('\n'),
              t('javaTooling.debug.environmentLower', 'environment')
            )
          }
        >
          <IdeaIcon name="copy" size={11} />
          {t('javaTooling.debug.copyAll', 'Copy All')}
        </Button>
      </div>
      <div className="scrollbar-sleek min-h-0 flex-1 overflow-auto">
        <div className="grid grid-cols-[minmax(0,0.85fr)_minmax(0,1.4fr)_auto] gap-2 border-b border-border/60 px-2 py-1 text-[9px] uppercase tracking-wide text-muted-foreground">
          <span>{t('javaTooling.debug.envName', 'Name')}</span>
          <span>{t('javaTooling.debug.envValue', 'Value')}</span>
          <span />
        </div>
        {filtered.map(([key, value]) => (
          <div
            key={key}
            className="group grid grid-cols-[minmax(0,0.85fr)_minmax(0,1.4fr)_auto] items-center gap-2 px-2 py-0.5 font-mono text-[10px] hover:bg-accent/40"
          >
            <span className="truncate text-foreground" title={key}>
              {key}
            </span>
            <span className="select-text truncate text-muted-foreground" title={value}>
              {value}
            </span>
            <button
              type="button"
              className="opacity-0 group-hover:opacity-100"
              aria-label={t('javaTooling.debug.copyVariable', 'Copy variable')}
              onClick={() => onCopy(`${key}=${value}`, key)}
            >
              <IdeaIcon name="copy" size={12} />
            </button>
          </div>
        ))}
        {filtered.length === 0 ? (
          <div className="px-3 py-3 text-[10px] text-muted-foreground">
            {rows.length === 0
              ? t(
                  'javaTooling.debug.environmentEmpty',
                  'Start a debug session to inspect environment variables.'
                )
              : t('javaTooling.debug.environmentNoMatch', 'No matching variables.')}
          </div>
        ) : null}
      </div>
    </div>
  )
}
