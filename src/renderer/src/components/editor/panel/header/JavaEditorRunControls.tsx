import { ChevronDown, Loader2, Settings } from 'lucide-react'
import { IdeaIcon } from '@/components/icons/IdeaIcon'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { useJavaTooling } from '@/components/right-sidebar/java-tooling/java-tooling-context'

export function JavaEditorRunControls(): React.JSX.Element {
  const t = useTranslate()
  const panel = useJavaTooling()
  const config = panel.config
  const status = panel.status
  const running =
    status.state === 'building' || status.state === 'starting' || status.state === 'running'
  const activeConfig = config?.activeTarget === 'spring-boot' ? config.springBoot : config
  const label =
    activeConfig?.name ??
    panel.model?.modules[0]?.artifactId ??
    t('javaTooling.panel.title', 'Java / Maven project')

  const run = (mode: 'run' | 'debug'): void => {
    if (!config) {
      panel.openConfigDialog()
      return
    }
    void panel.start(mode, config)
  }

  return (
    <div
      className="flex h-7 shrink-0 items-center gap-0.5 rounded-md border border-input bg-background/50 px-1"
      data-slot="java-run-controls"
    >
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="flex h-6 max-w-[160px] items-center gap-1 rounded px-1.5 text-[11px] text-foreground hover:bg-accent"
            aria-label={t('javaTooling.run.configuration', 'Run configuration')}
          >
            <span className="truncate">{label}</span>
            <ChevronDown className="size-3 shrink-0 text-muted-foreground" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-56">
          <DropdownMenuItem disabled>
            <span className="truncate">{activeConfig?.name ?? label}</span>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={panel.openConfigDialog}>
            <Settings />
            {t('javaTooling.run.editConfigurations', 'Edit Configurations…')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            disabled={!config}
            onSelect={() => config && void panel.start('run', config)}
          >
            <IdeaIcon name="run" size={14} />
            {t('javaTooling.run.runConfig', "Run '{{name}}'", {
              name: activeConfig?.name ?? label
            })}
            <DropdownMenuShortcut>{t('javaTooling.shortcuts.run', 'Ctrl R')}</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={!config}
            onSelect={() => config && void panel.start('debug', config)}
          >
            <IdeaIcon name="debug" size={14} />
            {t('javaTooling.run.debugConfig', "Debug '{{name}}'", {
              name: activeConfig?.name ?? label
            })}
            <DropdownMenuShortcut>
              {t('javaTooling.shortcuts.debug', 'Ctrl D')}
            </DropdownMenuShortcut>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <span className="mx-0.5 h-4 w-px bg-border" />
      {running ? (
        <Button
          size="icon-xs"
          variant="ghost"
          onClick={() => void panel.stop()}
          title={`${t('javaTooling.tomcat.stop', 'Stop Tomcat')} · ${t('javaTooling.shortcuts.stop', 'Cmd F2')}`}
          aria-label={t('javaTooling.tomcat.stop', 'Stop Tomcat')}
        >
          {panel.busy ? <Loader2 className="animate-spin" /> : <IdeaIcon name="stop" size={15} />}
        </Button>
      ) : (
        <>
          <Button
            size="icon-xs"
            variant="ghost"
            disabled={!config || panel.busy}
            onClick={() => run('run')}
            title={`${t('javaTooling.run.run', 'Run')} · ${t('javaTooling.shortcuts.run', 'Ctrl R')}`}
            aria-label={t('javaTooling.run.run', 'Run')}
          >
            {panel.busy ? <Loader2 className="animate-spin" /> : <IdeaIcon name="run" size={15} />}
          </Button>
          <Button
            size="icon-xs"
            variant="ghost"
            disabled={!config || panel.busy}
            onClick={() => run('debug')}
            title={`${t('javaTooling.run.debug', 'Debug')} · ${t('javaTooling.shortcuts.debug', 'Ctrl D')}`}
            aria-label={t('javaTooling.run.debug', 'Debug')}
          >
            <IdeaIcon name="debug" size={15} />
          </Button>
        </>
      )}
    </div>
  )
}
