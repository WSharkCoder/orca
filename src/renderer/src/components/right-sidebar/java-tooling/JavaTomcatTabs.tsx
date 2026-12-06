import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'

export type JavaTomcatTab = 'server' | 'deployment' | 'startup'

export function JavaTomcatTabs({
  tab,
  onSelect
}: {
  tab: JavaTomcatTab
  onSelect: (tab: JavaTomcatTab) => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="flex h-10 items-center gap-1 border-b border-border px-4">
      {(
        [
          ['server', t('javaTooling.config.server', 'Server')],
          ['deployment', t('javaTooling.config.deployment', 'Deployment')],
          ['startup', t('javaTooling.config.startup', 'Startup/Connection')]
        ] as const
      ).map(([value, label]) => (
        <button
          key={value}
          type="button"
          onClick={() => onSelect(value)}
          className={cn(
            'h-7 rounded px-2.5 text-[11px]',
            tab === value
              ? 'bg-accent text-foreground'
              : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground'
          )}
        >
          {label}
        </button>
      ))}
    </div>
  )
}
