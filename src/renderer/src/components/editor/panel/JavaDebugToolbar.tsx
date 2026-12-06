import { Loader2, MoreHorizontal } from 'lucide-react'
import { toast } from 'sonner'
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
import { cn } from '@/lib/class-names'
import { useJavaTooling } from '@/components/right-sidebar/java-tooling/java-tooling-context'

export function DebugToolbarButton({
  icon,
  label,
  onClick,
  disabled = false,
  active = false
}: {
  icon: React.ReactNode
  label: string
  onClick?: () => void
  disabled?: boolean
  active?: boolean
}): React.JSX.Element {
  return (
    <Button
      size="icon-xs"
      variant={active ? 'secondary' : 'ghost'}
      className="size-7"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={active || undefined}
      title={label}
    >
      {icon}
    </Button>
  )
}

export function JavaDebugToolbar({
  onCopy
}: {
  onCopy: (text: string, label: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  const panel = useJavaTooling()
  const debug = panel.debug
  const paused = debug.view.phase === 'paused'
  const running = debug.view.phase === 'running' || debug.view.phase === 'starting'
  const location = debug.view.location
  const springBootTarget = panel.config?.activeTarget === 'spring-boot'
  const sessionName = springBootTarget ? panel.config?.springBoot?.name : panel.config?.name

  const restart = async (): Promise<void> => {
    if (!panel.config) {
      return
    }
    await panel.stop()
    await panel.start('debug', panel.config)
  }

  const reloadClasses = async (): Promise<void> => {
    try {
      const result = await debug.reloadClasses()
      if (result.changed === 0) {
        toast.info(
          t(
            'javaTooling.debug.reloadNoChanges',
            'No changed classes. Build or edit a Java file first.'
          )
        )
        return
      }
      toast.success(
        result.failed > 0
          ? t(
              'javaTooling.debug.reloadPartial',
              '{{redefined}} of {{changed}} classes reloaded · {{failed}} failed',
              result
            )
          : t('javaTooling.debug.reloadResult', '{{redefined}} classes reloaded', result)
      )
    } catch (error) {
      toast.error(
        t('javaTooling.debug.reloadFailed', 'Could not reload classes: {{message}}', {
          message: error instanceof Error ? error.message : String(error)
        })
      )
    }
  }

  return (
    <div className="flex h-9 shrink-0 items-center gap-0.5 overflow-x-auto overflow-y-hidden border-b border-border/60 px-2">
      <span className="mr-1 flex h-6 items-center gap-1.5 rounded bg-accent px-2 text-[10px] text-foreground">
        <span
          className={cn(
            'size-1.5 rounded-full',
            paused ? 'bg-status-success' : 'bg-muted-foreground/40'
          )}
        />
        {sessionName ?? t('javaTooling.debug.unknownSession', 'Java application')}
      </span>
      <DebugToolbarButton
        icon={<IdeaIcon name="restart" size={16} />}
        label={t('javaTooling.debug.restart', 'Restart debugger')}
        disabled={!panel.config || panel.busy}
        onClick={() => void restart()}
      />
      <DebugToolbarButton
        icon={<IdeaIcon name="stop" size={16} />}
        label={t('javaTooling.tomcat.stop', 'Stop Tomcat')}
        disabled={!running && !paused}
        onClick={() => void panel.stop()}
      />
      <DebugToolbarButton
        icon={<IdeaIcon name="pause" size={16} />}
        label={t('javaTooling.debug.pause', 'Pause program')}
        disabled={!running}
        onClick={() => void debug.pause()}
      />
      <span className="mx-1 h-4 w-px bg-border" />
      <DebugToolbarButton
        icon={
          panel.busy ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <IdeaIcon name="resume" size={16} />
          )
        }
        label={t('javaTooling.debug.resume', 'Resume')}
        disabled={!paused}
        onClick={() => void debug.resume()}
      />
      <DebugToolbarButton
        icon={<IdeaIcon name="stepOver" size={16} />}
        label={t('javaTooling.debug.stepOver', 'Step over')}
        disabled={!paused}
        onClick={() => void debug.step('over')}
      />
      <DebugToolbarButton
        icon={<IdeaIcon name="stepInto" size={16} />}
        label={t('javaTooling.debug.stepInto', 'Step into')}
        disabled={!paused}
        onClick={() => void debug.step('into')}
      />
      <DebugToolbarButton
        icon={<IdeaIcon name="forceStepInto" size={16} />}
        label={t('javaTooling.debug.forceStepInto', 'Force step into')}
        disabled={!paused}
        onClick={() => void debug.step('into')}
      />
      <DebugToolbarButton
        icon={<IdeaIcon name="stepOut" size={16} />}
        label={t('javaTooling.debug.stepOut', 'Step out')}
        disabled={!paused}
        onClick={() => void debug.step('out')}
      />
      <DebugToolbarButton
        icon={<IdeaIcon name="runToCursor" size={16} />}
        label={t('javaTooling.debug.runToCursor', 'Run to cursor')}
        disabled={!paused}
        onClick={() => void debug.runToCursor()}
      />
      <DebugToolbarButton
        icon={<IdeaIcon name="evaluate" size={16} />}
        label={t('javaTooling.debug.evaluateAction', 'Evaluate expression')}
        disabled={!paused}
        onClick={() => panel.setDebugEvaluateOpen(true)}
      />
      <DebugToolbarButton
        icon={<IdeaIcon name="muteBreakpoints" size={16} />}
        label={
          debug.muted
            ? t('javaTooling.debug.unmuteBreakpoints', 'Unmute breakpoints')
            : t('javaTooling.debug.muteBreakpoints', 'Mute breakpoints')
        }
        active={debug.muted}
        onClick={() => void debug.setMuted(!debug.muted)}
      />
      <DebugToolbarButton
        icon={<IdeaIcon name="viewBreakpoints" size={16} />}
        label={t('javaTooling.debug.viewBreakpoints', 'View breakpoints')}
        onClick={() => panel.setDebugBreakpointsOpen(true)}
      />
      <DebugToolbarButton
        icon={<IdeaIcon name="reloadChangedClasses" size={16} />}
        label={t('javaTooling.debug.reloadClasses', 'Reload Changed Classes')}
        disabled={(!paused && !running) || panel.busy}
        onClick={() => void reloadClasses()}
      />
      <DebugToolbarButton
        icon={<IdeaIcon name="showCurrentFrame" size={16} />}
        label={t('javaTooling.debug.showExecutionPoint', 'Show execution point')}
        disabled={!paused}
        onClick={() => debug.showExecutionPoint()}
      />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            size="icon-xs"
            variant="ghost"
            className="size-7"
            aria-label={t('javaTooling.debug.more', 'More')}
            title={t('javaTooling.debug.more', 'More')}
          >
            <MoreHorizontal className="size-3.5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-56">
          <DropdownMenuItem disabled={!paused} onSelect={() => void debug.runToCursor()}>
            <IdeaIcon name="runToCursor" size={14} />
            {t('javaTooling.debug.runToCursor', 'Run to cursor')}
            <DropdownMenuShortcut>
              {t('javaTooling.debug.shortcutRunToCursor', '⌥F9')}
            </DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!paused} onSelect={() => void debug.runToCursor()}>
            <IdeaIcon name="forceRunToCursor" size={14} />
            {t('javaTooling.debug.forceRunToCursor', 'Force run to cursor')}
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!paused} onSelect={() => panel.setDebugEvaluateOpen(true)}>
            <IdeaIcon name="evaluate" size={14} />
            {t('javaTooling.debug.evaluateAction', 'Evaluate expression')}
            <DropdownMenuShortcut>
              {t('javaTooling.debug.shortcutEvaluate', '⌥F8')}
            </DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!paused} onSelect={() => void debug.step('over')}>
            <IdeaIcon name="forceStepOver" size={14} />
            {t('javaTooling.debug.forceStepOver', 'Force step over')}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            disabled={!paused || debug.view.selectedFrameIndex <= 0}
            onSelect={() => void debug.dropFrame()}
          >
            <IdeaIcon name="popFrame" size={14} />
            {t('javaTooling.debug.dropFrame', 'Drop Frame')}
          </DropdownMenuItem>
          <DropdownMenuItem disabled={!paused} onSelect={() => debug.showExecutionPoint()}>
            <IdeaIcon name="showCurrentFrame" size={14} />
            {t('javaTooling.debug.showExecutionPoint', 'Show execution point')}
            <DropdownMenuShortcut>
              {t('javaTooling.debug.shortcutExecutionPoint', '⌥F10')}
            </DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            disabled={(!paused && !running) || panel.busy}
            onSelect={() => void reloadClasses()}
          >
            <IdeaIcon name="reloadChangedClasses" size={14} />
            {t('javaTooling.debug.reloadClasses', 'Reload Changed Classes')}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => panel.setDebugBreakpointsOpen(true)}>
            <IdeaIcon name="viewBreakpoints" size={14} />
            {t('javaTooling.debug.viewBreakpoints', 'View breakpoints')}
            <DropdownMenuShortcut>
              {t('javaTooling.debug.shortcutBreakpoints', '⇧⌘F8')}
            </DropdownMenuShortcut>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <DebugToolbarButton
        icon={<IdeaIcon name="copy" size={16} />}
        label={t('javaTooling.debug.copyStack', 'Copy stack')}
        disabled={debug.view.frames.length === 0}
        onClick={() =>
          onCopy(
            debug.view.frames
              .map(
                (frame) =>
                  `${frame.className}.${frame.methodName}(${frame.sourceName}:${frame.line})`
              )
              .join('\n'),
            t('javaTooling.debug.stack', 'stack')
          )
        }
      />
      <span className="ml-auto truncate text-[10px] text-muted-foreground">
        {location
          ? `${location.sourceName}:${location.line} · ${location.className}.${location.methodName}`
          : ''}
      </span>
    </div>
  )
}
