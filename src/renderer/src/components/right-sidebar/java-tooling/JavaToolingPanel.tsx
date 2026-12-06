import { Check, Download, Loader2, Settings } from 'lucide-react'
import type { JavaRunStatus } from '../../../../../shared/java-tooling/run/java-run-configuration'
import { IdeaIcon } from '@/components/icons/IdeaIcon'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { useJavaTooling } from './java-tooling-context'
import { JavaMavenTree } from './JavaMavenTree'

function stateLabel(t: ReturnType<typeof useTranslate>, status: JavaRunStatus): string {
  switch (status.state) {
    case 'idle':
      return t('javaTooling.status.idle', 'Idle')
    case 'building':
      return t('javaTooling.status.building', 'Building')
    case 'starting':
      return t('javaTooling.status.starting', 'Starting')
    case 'running':
      return status.mode === 'debug'
        ? t('javaTooling.status.debugging', 'Debugging')
        : t('javaTooling.status.running', 'Running')
    case 'failed':
      return t('javaTooling.status.failed', 'Failed')
    case 'stopped':
      return t('javaTooling.status.stopped', 'Stopped')
  }
}

export function JavaToolingPanel(): React.JSX.Element {
  const t = useTranslate()
  const panel = useJavaTooling()
  const model = panel.model
  const module = model?.modules[0]
  const config = panel.config
  const springBootConfig = config?.activeTarget === 'spring-boot' ? config.springBoot : null
  const status = panel.status
  const running =
    status.state === 'building' || status.state === 'starting' || status.state === 'running'
  const jars = model?.classpath ?? []
  const sources = model?.dependencySourceFiles?.length ?? 0

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-slot="java-tooling-panel">
      <div className="flex items-center gap-2 border-b border-border/60 px-3 py-2.5">
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-medium">{t('javaTooling.panel.tab', 'Java')}</div>
          <div className="truncate text-[10px] text-muted-foreground">
            {module?.artifactId ?? t('javaTooling.panel.title', 'Java / Maven project')}
            {module?.packaging ? ` · ${module.packaging}` : ''}
          </div>
        </div>
        <Button
          size="toolbar"
          variant="outline"
          onClick={() => void panel.resolveMaven()}
          disabled={panel.busy}
          title={t('javaTooling.maven.sync', 'Sync')}
        >
          {panel.busy ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <IdeaIcon name="mavenSync" size={14} />
          )}
          {t('javaTooling.maven.sync', 'Sync')}
        </Button>
        <Button
          size="icon-toolbar"
          variant="ghost"
          onClick={() => void panel.resolveMaven()}
          disabled={panel.busy}
          aria-label={t('javaTooling.maven.downloadSources', 'Download Sources')}
          title={t('javaTooling.maven.downloadSources', 'Download Sources')}
        >
          <Download />
        </Button>
        <Button
          size="icon-toolbar"
          variant="ghost"
          onClick={() => void panel.runMavenGoal('package')}
          disabled={panel.busy || panel.mavenGoal !== null}
          aria-label={t('javaTooling.maven.runBuild', 'Run Maven Build')}
          title={t('javaTooling.maven.runBuild', 'Run Maven Build')}
        >
          {panel.mavenGoal === 'package' ? (
            <Loader2 className="animate-spin" />
          ) : (
            <IdeaIcon name="run" size={15} />
          )}
        </Button>
      </div>

      <div className="flex items-center gap-1.5 border-b border-border/60 px-3 py-2 text-[11px]">
        <span
          className={cn(
            'size-1.5 rounded-full',
            model?.status === 'failed' ? 'bg-destructive' : 'bg-status-success'
          )}
        />
        <span className="font-medium text-foreground">{t('javaTooling.maven.label', 'Maven')}</span>
        <span className="truncate text-muted-foreground">
          {model?.status === 'failed'
            ? model.error
            : t('javaTooling.maven.counts', '{{jars}} jars · {{sources}} sources', {
                jars: jars.length,
                sources: String(sources)
              })}
        </span>
        <span className="ml-auto shrink-0 text-[10px] text-status-success">
          {model?.status === 'ready' ? t('javaTooling.maven.syncedShort', 'Synced') : ''}
        </span>
      </div>

      <JavaMavenTree />

      <div className="border-t border-border/60 p-2.5">
        <div className="rounded-md border border-border/60 bg-background/40 p-2.5">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-[11px] font-medium text-foreground">
              {springBootConfig?.name ?? t('javaTooling.tomcat.localConfig', 'Tomcat Local')}
            </span>
            <span
              className={cn(
                'size-1.5 rounded-full',
                running ? 'bg-status-success' : 'bg-muted-foreground/40'
              )}
            />
            <span className="text-[10px] text-muted-foreground">{stateLabel(t, status)}</span>
            <span className="ml-auto text-[10px] text-muted-foreground">
              {springBootConfig
                ? `:${springBootConfig.httpPort}`
                : config
                  ? `:${config.httpPort}`
                  : ''}
            </span>
          </div>
          <div className="mt-1 truncate text-[10px] text-muted-foreground">
            {status.url ??
              (springBootConfig
                ? `${t('javaTooling.springBoot.httpPort', 'Server port')} :${springBootConfig.httpPort} · ${t(
                    'javaTooling.tomcat.debugShort',
                    'Debug'
                  )} :${springBootConfig.debugPort}`
                : config
                  ? `${t('javaTooling.tomcat.contextShort', 'Context')} ${config.contextPath} · ${t(
                      'javaTooling.tomcat.debugShort',
                      'Debug'
                    )} :${config.debugPort}`
                  : t('javaTooling.tomcat.notConfigured', 'Tomcat is not configured yet.'))}
          </div>
          <div className="mt-2 flex items-center gap-1">
            <Button
              size="icon-toolbar"
              variant="ghost"
              disabled={!config || panel.busy || running}
              onClick={() => config && void panel.start('run', config)}
              aria-label={t('javaTooling.tomcat.run', 'Run on Tomcat')}
              title={`${t('javaTooling.tomcat.run', 'Run on Tomcat')} · ${t('javaTooling.shortcuts.run', 'Ctrl R')}`}
            >
              <IdeaIcon name="run" size={16} />
            </Button>
            <Button
              size="icon-toolbar"
              variant="ghost"
              disabled={!config || panel.busy || running}
              onClick={() => config && void panel.start('debug', config)}
              aria-label={t('javaTooling.tomcat.debug', 'Debug on Tomcat')}
              title={`${t('javaTooling.tomcat.debug', 'Debug on Tomcat')} · ${t('javaTooling.shortcuts.debug', 'Ctrl D')}`}
            >
              <IdeaIcon name="debug" size={16} />
            </Button>
            {running ? (
              <Button
                size="toolbar"
                variant="ghost"
                onClick={() => void panel.stop()}
                aria-label={t('javaTooling.tomcat.stop', 'Stop Tomcat')}
                title={`${t('javaTooling.tomcat.stop', 'Stop Tomcat')} · ${t('javaTooling.shortcuts.stop', 'Cmd F2')}`}
              >
                <IdeaIcon name="stop" size={16} />
                {t('javaTooling.stop', 'Stop')}
              </Button>
            ) : null}
            <Button
              size="icon-toolbar"
              variant="outline"
              className="ml-auto"
              onClick={panel.openConfigDialog}
              aria-label={t('javaTooling.tomcat.configure', 'Configure Tomcat')}
              title={t('javaTooling.tomcat.configure', 'Configure Tomcat')}
            >
              <Settings className="size-3.5" />
            </Button>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1.5 border-t border-border/60 px-3 py-1.5 text-[10px] text-muted-foreground">
        {model?.status === 'ready' ? (
          <Check className="size-3 text-status-success" />
        ) : (
          <span className="size-1.5 rounded-full bg-muted-foreground/40" />
        )}
        {model?.status === 'ready'
          ? t('javaTooling.maven.synced', 'Maven synced')
          : t('javaTooling.maven.notSynced', 'Maven not synced')}
        <span className="ml-auto">{module?.packaging?.toUpperCase() ?? ''}</span>
      </div>
    </div>
  )
}
