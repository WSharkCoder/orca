import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronUp, X } from 'lucide-react'
import { toast } from 'sonner'
import { IdeaIcon } from '@/components/icons/IdeaIcon'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import {
  useJavaTooling,
  type JavaDebugViewTab
} from '@/components/right-sidebar/java-tooling/java-tooling-context'
import { JavaBreakpointsDialog } from './JavaBreakpointsDialog'
import { JavaDebugEnvironmentView } from './JavaDebugEnvironmentView'
import { JavaDebugLogView } from './JavaDebugLogView'
import { JavaDebugThreadsView } from './JavaDebugThreadsView'
import { DebugToolbarButton, JavaDebugToolbar } from './JavaDebugToolbar'
import { JavaEvaluateDialog } from './JavaEvaluateDialog'

const VIEW_TABS: readonly {
  id: JavaDebugViewTab
  key: string
  fallback: string
  extra?: boolean
}[] = [
  { id: 'threads', key: 'javaTooling.debug.threads', fallback: 'Threads & Variables' },
  { id: 'maven', key: 'javaTooling.debug.maven', fallback: 'Maven' },
  { id: 'server', key: 'javaTooling.debug.server', fallback: 'Server' },
  {
    id: 'catalina',
    key: 'javaTooling.debug.catalina',
    fallback: 'Tomcat Catalina Log'
  },
  {
    id: 'localhost',
    key: 'javaTooling.debug.localhost',
    fallback: 'Tomcat Localhost Log'
  },
  {
    id: 'environment',
    key: 'javaTooling.debug.environment',
    fallback: 'Environment',
    extra: true
  }
]

export function JavaDebugDock(): React.JSX.Element | null {
  const t = useTranslate()
  const panel = useJavaTooling()
  const view = panel.debugView
  const setView = panel.setDebugView
  const open = panel.debugPanelOpen
  const debug = panel.debug
  const paused = debug.view.phase === 'paused'
  const running = debug.view.phase === 'running' || debug.view.phase === 'starting'
  const selectedThread =
    debug.view.threads.find((thread) => thread.id === debug.view.selectedThreadId) ??
    debug.view.threads[0]
  const selectedFrame =
    debug.view.frames.find((frame) => frame.index === debug.view.selectedFrameIndex) ??
    debug.view.frames[0]
  const frameLabel = selectedFrame
    ? `${selectedFrame.className.split('.').at(-1)}.${selectedFrame.methodName}:${selectedFrame.line}`
    : null
  const springBootTarget = panel.config?.activeTarget === 'spring-boot'
  const visibleTabs = springBootTarget
    ? VIEW_TABS.filter((tab) => tab.id !== 'catalina' && tab.id !== 'localhost')
    : VIEW_TABS
  const [dockHeight, setDockHeight] = useState(300)
  const resize = useRef<{ startY: number; startHeight: number } | null>(null)

  useEffect(() => {
    if (paused) {
      setView('threads')
    }
  }, [paused, setView])

  const beginResize = (event: React.PointerEvent<HTMLDivElement>): void => {
    event.preventDefault()
    resize.current = { startY: event.clientY, startHeight: dockHeight }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const updateResize = (event: React.PointerEvent<HTMLDivElement>): void => {
    const start = resize.current
    if (!start) {
      return
    }
    const next = start.startHeight + start.startY - event.clientY
    setDockHeight(Math.min(Math.max(180, next), Math.max(180, window.innerHeight - 180)))
  }

  const endResize = (event: React.PointerEvent<HTMLDivElement>): void => {
    resize.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  const copyText = (text: string, label: string): void => {
    void window.api.ui
      .writeClipboardText(text)
      .then(() => toast.success(t('javaTooling.debug.copied', 'Copied {{label}}', { label })))
      .catch(() =>
        toast.error(t('javaTooling.debug.copyFailed', 'Could not copy {{label}}', { label }))
      )
  }

  if (!open) {
    return (
      <div className="flex h-8 shrink-0 items-center gap-2 border-t border-border/60 bg-sidebar/60 px-2 text-[11px]">
        <button
          type="button"
          className="flex h-6 items-center gap-1.5 rounded px-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
          onClick={() => panel.setDebugPanelOpen(true)}
        >
          <IdeaIcon name="debug" size={13} />
          {t('javaTooling.debug.tab', 'Debug')}
          {paused ? <span className="size-1.5 rounded-full bg-status-success" /> : null}
        </button>
        <span className="ml-auto flex items-center gap-1.5 text-[10px] text-muted-foreground">
          <span className="size-1.5 rounded-full bg-status-success" />
          {panel.config
            ? t('javaTooling.debug.tomcatPort', 'Tomcat :{{port}}', {
                port: panel.config.httpPort
              })
            : ''}
        </span>
        <ChevronUp className="size-3 text-muted-foreground" />
      </div>
    )
  }

  return (
    <div
      className="relative flex min-h-[180px] max-h-[75vh] shrink-0 flex-col border-t border-border/70 bg-background"
      style={{ height: dockHeight }}
      data-slot="java-debug-dock"
    >
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label={t('javaTooling.debug.resizeDock', 'Resize debugger height')}
        title={t('javaTooling.debug.resizeDock', 'Resize debugger height')}
        className="absolute inset-x-0 -top-1 z-20 h-2 cursor-row-resize touch-none transition-colors hover:bg-ring/20 active:bg-ring/30"
        onPointerDown={beginResize}
        onPointerMove={updateResize}
        onPointerUp={endResize}
        onPointerCancel={endResize}
        onDoubleClick={() => setDockHeight(300)}
      />
      <div className="flex h-8 shrink-0 items-center gap-1 border-b border-border/60 bg-sidebar/50 px-2">
        <div className="flex h-6 items-center gap-1.5 rounded bg-accent px-2 text-[11px] text-foreground">
          <IdeaIcon name={view === 'maven' ? 'mavenProject' : 'debug'} size={13} />
          {view === 'maven'
            ? t('javaTooling.debug.maven', 'Maven')
            : t('javaTooling.debug.tab', 'Debug')}
          {paused && view !== 'maven' ? (
            <span className="size-1.5 rounded-full bg-status-success" />
          ) : null}
        </div>
        <span className="text-[11px] text-muted-foreground">
          {view === 'maven'
            ? panel.mavenGoal
              ? t('javaTooling.debug.mavenRunning', 'Running {{goal}}', {
                  goal: panel.mavenGoal
                })
              : t('javaTooling.debug.mavenIdle', 'Build output')
            : paused
              ? t('javaTooling.debug.paused', 'Paused')
              : running
                ? t('javaTooling.debug.runningShort', 'Running')
                : t('javaTooling.debug.idle', 'No active session')}
        </span>
        <span className="ml-auto flex items-center gap-0.5">
          <DebugToolbarButton
            icon={<span className="text-[12px] leading-none">⋯</span>}
            label={t('javaTooling.debug.more', 'More')}
            disabled
          />
          <DebugToolbarButton
            icon={<ChevronDown className="size-3.5" />}
            label={t('javaTooling.debug.collapse', 'Collapse debugger')}
            onClick={() => panel.setDebugPanelOpen(false)}
          />
          <DebugToolbarButton
            icon={<X className="size-3.5" />}
            label={t('javaTooling.debug.close', 'Close debugger')}
            onClick={() => panel.setDebugPanelOpen(false)}
          />
        </span>
      </div>

      {view === 'maven' ? null : <JavaDebugToolbar onCopy={copyText} />}

      <div className="flex h-7 shrink-0 items-center gap-0.5 overflow-x-auto overflow-y-hidden border-b border-border/60 px-2">
        {visibleTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setView(tab.id)}
            className={cn(
              'h-5 rounded px-2 text-[10px]',
              view === tab.id
                ? 'bg-accent text-foreground'
                : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground'
            )}
          >
            {t(tab.key, tab.fallback)}
            {tab.extra ? (
              <span className="rounded bg-theme-accent/15 px-1 text-[8px] text-theme-accent">
                {t('javaTooling.debug.orcaBadge', 'Orca')}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-hidden">
        {view === 'environment' ? (
          <JavaDebugEnvironmentView environment={panel.environment} onCopy={copyText} />
        ) : view === 'threads' ? (
          paused || running ? (
            <JavaDebugThreadsView
              threads={debug.view.threads}
              frames={debug.view.frames}
              variables={debug.view.variables}
              selectedThreadId={selectedThread?.id ?? null}
              selectedFrameIndex={debug.view.selectedFrameIndex}
              onSelectThread={(threadId) => void debug.selectThread(threadId)}
              onSelectFrame={(frameIndex) => void debug.selectFrame(frameIndex)}
              onEvaluate={() => panel.setDebugEvaluateOpen(true)}
              onDropFrame={() => void debug.dropFrame()}
              onCopy={copyText}
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-[11px] text-muted-foreground">
              <span>{t('javaTooling.debug.noSession', 'No active debug session.')}</span>
              {panel.config ? (
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => void panel.start('debug', panel.config!)}
                >
                  <IdeaIcon name="debug" size={13} />
                  {t('javaTooling.debug.start', 'Start Debug')}
                </Button>
              ) : null}
            </div>
          )
        ) : (
          <JavaDebugLogView
            text={panel.logs[view]}
            label={
              view === 'maven'
                ? t('javaTooling.debug.maven', 'Maven')
                : view === 'catalina'
                  ? t('javaTooling.debug.catalina', 'Tomcat Catalina Log')
                  : view === 'localhost'
                    ? t('javaTooling.debug.localhost', 'Tomcat Localhost Log')
                    : t('javaTooling.debug.server', 'Server')
            }
            emptyMessage={
              view === 'maven'
                ? t('javaTooling.debug.mavenEmpty', 'Run a Maven goal to see build output here.')
                : t(
                    'javaTooling.output.empty',
                    'Run or debug the project to see Tomcat output here.'
                  )
            }
            hint={
              view === 'maven'
                ? t('javaTooling.debug.mavenLogHint', 'Maven build output · live')
                : undefined
            }
            onCopy={copyText}
            onClear={() => panel.clearLog(view)}
          />
        )}
      </div>
      <JavaEvaluateDialog
        open={panel.debugEvaluateOpen}
        onOpenChange={panel.setDebugEvaluateOpen}
        frameLabel={frameLabel}
        onEvaluate={debug.evaluate}
      />
      <JavaBreakpointsDialog
        open={panel.debugBreakpointsOpen}
        onOpenChange={panel.setDebugBreakpointsOpen}
      />
    </div>
  )
}
