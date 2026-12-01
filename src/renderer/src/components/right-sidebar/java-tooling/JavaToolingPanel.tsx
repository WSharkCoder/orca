import { useEffect, useRef, useState } from 'react'
import { Coffee, Loader2, RefreshCw } from 'lucide-react'
import type {
  JavaRunConfiguration,
  JavaRunStatus
} from '../../../../../shared/java-tooling/run/java-run-configuration'
import { useAppStore } from '@/store'
import { useTranslate } from '@/i18n/use-translate'
import { Button } from '@/components/ui/button'
import { JavaTomcatForm } from './JavaTomcatForm'
import { JavaDebugView } from './JavaDebugView'
import { useJavaToolingPanel } from './use-java-tooling-panel'

function stateLabel(t: ReturnType<typeof useTranslate>, status: JavaRunStatus): string {
  switch (status.state) {
    case 'idle':
      return t('javaTooling.status.idle', 'Idle')
    case 'building':
      return t('javaTooling.status.building', 'Building')
    case 'starting':
      return t('javaTooling.status.starting', 'Starting')
    case 'running':
      return t('javaTooling.status.running', 'Running')
    case 'failed':
      return t('javaTooling.status.failed', 'Failed')
    case 'stopped':
      return t('javaTooling.status.stopped', 'Stopped')
  }
}

function JavaRunOutput({ log, status }: { log: string; status: JavaRunStatus }): React.JSX.Element {
  const t = useTranslate()
  const ref = useRef<HTMLPreElement>(null)
  useEffect(() => {
    const element = ref.current
    if (element) {
      element.scrollTop = element.scrollHeight
    }
  }, [log])
  return (
    <div className="flex min-h-0 flex-1 flex-col border-t border-border/60">
      <div className="flex items-center gap-2 px-3 py-1.5 text-[11px] text-muted-foreground">
        <span>{t('javaTooling.output.title', 'Run output')}</span>
        {status.url ? <span className="truncate text-foreground/70">{status.url}</span> : null}
      </div>
      <pre
        ref={ref}
        className="scrollbar-sleek m-0 min-h-0 flex-1 overflow-auto whitespace-pre-wrap break-words px-3 pb-3 font-mono text-[11px] leading-relaxed text-muted-foreground"
      >
        {log ||
          t('javaTooling.output.empty', 'Run or debug the project to see Tomcat output here.')}
      </pre>
    </div>
  )
}

export function JavaToolingPanel(): React.JSX.Element {
  const t = useTranslate()
  const activeWorktreeId = useAppStore((state) => state.activeWorktreeId)
  const worktree = useAppStore((state) =>
    activeWorktreeId ? state.getKnownWorktreeById(activeWorktreeId) : null
  )
  const rootPath = worktree?.path ?? ''
  const panel = useJavaToolingPanel(activeWorktreeId, rootPath)
  const [draft, setDraft] = useState<JavaRunConfiguration | null>(null)

  useEffect(() => {
    if (panel.config) {
      setDraft(panel.config)
    }
  }, [panel.config])

  const status = panel.status
  const busy = panel.busy || status.state === 'building' || status.state === 'starting'
  const running =
    status.state === 'building' || status.state === 'starting' || status.state === 'running'

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b border-border/60 px-3 py-2">
        <Coffee className="size-4 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-medium">
            {panel.model?.modules[0]?.artifactId ??
              t('javaTooling.panel.title', 'Java / Maven project')}
          </div>
          <div className="truncate text-[11px] text-muted-foreground">
            {stateLabel(t, status)}
            {status.message ? ` · ${status.message}` : ''}
          </div>
        </div>
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label={t('javaTooling.panel.refresh', 'Resolve Maven dependencies')}
          onClick={() => void panel.resolveMaven()}
          disabled={panel.busy}
        >
          {panel.busy ? <Loader2 className="animate-spin" /> : <RefreshCw />}
        </Button>
      </div>

      <div className="border-b border-border/60 px-3 py-2 text-[11px] text-muted-foreground">
        {panel.model?.status === 'failed'
          ? panel.model.error
          : t(
              'javaTooling.maven.summary',
              '{{modules}} module(s) · {{jars}} jars · {{sources}} sources',
              {
                modules: panel.model?.modules.length ?? 0,
                jars: panel.model?.classpath.length ?? 0,
                sources: panel.model?.dependencySourceFiles?.length ?? 0
              }
            )}
      </div>

      {draft ? (
        <JavaTomcatForm
          config={draft}
          disabled={busy}
          running={running}
          onChange={setDraft}
          onSave={() => void panel.saveConfig(draft)}
          onRun={() => void panel.start('run', draft)}
          onDebug={() => void panel.start('debug', draft)}
          onStop={() => void panel.stop()}
        />
      ) : (
        <div className="px-3 py-4 text-center text-xs text-muted-foreground">
          {t('javaTooling.panel.loading', 'Loading Maven project…')}
        </div>
      )}

      <JavaDebugView debug={panel.debug} />
      <JavaRunOutput log={panel.log} status={status} />
    </div>
  )
}
