import { ChevronDown, FolderOpen, Loader2 } from 'lucide-react'
import type { JavaRuntimeCandidate } from '../../../../../shared/java-tooling/run/java-runtime-candidate'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { javaConfigInputClass } from './JavaConfigField'

export function JavaRuntimePathField({
  value,
  placeholder,
  candidates,
  picking,
  onBrowse,
  onChange,
  suffix
}: {
  value: string
  placeholder: string
  candidates: JavaRuntimeCandidate[]
  picking: boolean
  onBrowse: () => void
  onChange: (value: string) => void
  suffix?: React.ReactNode
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex min-w-0 items-center gap-2">
        <input
          className={javaConfigInputClass}
          value={value}
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
        />
        {candidates.length > 0 ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                size="toolbar"
                variant="outline"
                aria-label={t('javaTooling.config.detectedRuntimes', 'Detected runtimes')}
                title={t('javaTooling.config.detectedRuntimes', 'Detected runtimes')}
              >
                <ChevronDown className="size-3.5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-80">
              <DropdownMenuLabel>
                {t('javaTooling.config.detectedRuntimes', 'Detected runtimes')}
              </DropdownMenuLabel>
              {candidates.map((candidate) => (
                <DropdownMenuItem key={candidate.path} onSelect={() => onChange(candidate.path)}>
                  <span className="flex w-full min-w-0 flex-col gap-0.5">
                    <span className="truncate text-[11px]">
                      {candidate.label}
                      {candidate.preferred
                        ? ` · ${t('javaTooling.config.defaultRuntime', 'default')}`
                        : ''}
                    </span>
                    <span className="w-full truncate font-mono text-[9px] text-muted-foreground">
                      {candidate.path}
                    </span>
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
        <Button size="toolbar" variant="outline" onClick={onBrowse} disabled={picking}>
          {picking ? <Loader2 className="animate-spin" /> : <FolderOpen className="size-3.5" />}
          {t('javaTooling.config.browse', 'Browse')}
        </Button>
        {suffix}
      </div>
      {candidates.length === 0 ? (
        <div className="text-[9px] text-muted-foreground">
          {t(
            'javaTooling.config.noRuntimes',
            'No installed runtimes detected. Browse to select a directory.'
          )}
        </div>
      ) : null}
    </div>
  )
}
