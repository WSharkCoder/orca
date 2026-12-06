import type { JavaBreakpoint } from '../../../../../shared/java-tooling/debug/java-debug-protocol'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { getRelativePathInsideRoot } from '@/lib/path'
import { fileName } from './java-breakpoint-model'

function SuspendRow(): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="mt-4 flex items-center gap-2 text-[11px] text-muted-foreground">
      <span>{t('javaTooling.debug.suspend', 'Suspend')}:</span>
      <span className="rounded border border-border px-2 py-0.5 text-[10px] text-foreground">
        {t('javaTooling.debug.suspendAll', 'All')}
      </span>
      <span className="rounded border border-border/50 px-2 py-0.5 text-[10px] opacity-50">
        {t('javaTooling.debug.suspendThread', 'Thread')}
      </span>
    </div>
  )
}

export function JavaBreakpointDetails({
  breakpoint,
  rootPath,
  onRemove,
  onReveal,
  onEnabledChange,
  onFlagsChange
}: {
  breakpoint: JavaBreakpoint
  rootPath: string
  onRemove: () => void
  onReveal: () => void
  onEnabledChange: (enabled: boolean) => void
  onFlagsChange: (flags: { caught?: boolean; uncaught?: boolean }) => void
}): React.JSX.Element {
  const t = useTranslate()
  const isException = breakpoint.kind === 'exception'
  const isMethod = breakpoint.kind === 'method'
  const title = isException
    ? t('javaTooling.debug.anyException', 'Any exception')
    : isMethod
      ? `${breakpoint.className ?? ''}.${breakpoint.methodName ?? ''}()`
      : fileName(breakpoint.filePath)
  const relativePath =
    getRelativePathInsideRoot(breakpoint.filePath, rootPath) ?? breakpoint.filePath
  const path = isException
    ? t('javaTooling.debug.exceptionGroup', 'Java Exception Breakpoints')
    : `${relativePath}:${breakpoint.line}`

  return (
    <div className="scrollbar-sleek flex-1 overflow-auto px-5 py-4">
      <div className="text-[12px] font-semibold">{title}</div>
      <div className="mt-1 break-all font-mono text-[10px] text-muted-foreground">{path}</div>
      <label className="mt-4 flex items-center gap-2 text-[11px] text-foreground">
        <input
          type="checkbox"
          className="size-3 accent-[var(--theme-accent)]"
          checked={breakpoint.enabled}
          onChange={(event) => onEnabledChange(event.target.checked)}
        />
        {t('javaTooling.debug.enabled', 'Enabled')}
      </label>
      <SuspendRow />
      {isException ? (
        <div className="mt-4 rounded-md border border-border/60 bg-background/40 px-3 py-2">
          <div className="text-[10px] font-medium text-foreground">
            {t('javaTooling.debug.notifications', 'Notifications')}
          </div>
          <label className="mt-2 flex items-center gap-2 text-[10px] text-muted-foreground">
            <input
              type="checkbox"
              className="size-3 accent-[var(--theme-accent)]"
              checked={breakpoint.caught !== false}
              onChange={(event) => onFlagsChange({ caught: event.target.checked })}
            />
            {t('javaTooling.debug.caughtException', 'Caught exception')}
          </label>
          <label className="mt-1.5 flex items-center gap-2 text-[10px] text-muted-foreground">
            <input
              type="checkbox"
              className="size-3 accent-[var(--theme-accent)]"
              checked={breakpoint.uncaught !== false}
              onChange={(event) => onFlagsChange({ uncaught: event.target.checked })}
            />
            {t('javaTooling.debug.uncaughtException', 'Uncaught exception')}
          </label>
        </div>
      ) : null}
      <div className="mt-4 flex items-center gap-2">
        {isException ? null : (
          <Button size="xs" variant="outline" onClick={onReveal}>
            {t('javaTooling.debug.goToSource', 'Go to source')}
          </Button>
        )}
        <Button size="xs" variant="destructive" onClick={onRemove}>
          {t('javaTooling.debug.removeBreakpoint', 'Remove breakpoint')}
        </Button>
      </div>
    </div>
  )
}
