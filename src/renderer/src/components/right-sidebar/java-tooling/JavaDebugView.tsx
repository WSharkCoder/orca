import { ArrowDown, ArrowUp, Play, Redo2 } from 'lucide-react'
import type { JavaStepKind } from '../../../../../shared/java-tooling/debug/java-debug-protocol'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { Button } from '@/components/ui/button'
import type { JavaDebugSessionState } from './use-java-debug-session'

export function JavaDebugView({
  debug
}: {
  debug: JavaDebugSessionState
}): React.JSX.Element | null {
  const t = useTranslate()
  const { view } = debug
  if (view.phase === 'idle') {
    return null
  }
  const paused = view.phase === 'paused'
  const step = (kind: JavaStepKind): void => {
    void debug.step(kind)
  }
  return (
    <div className="flex min-h-0 flex-col border-t border-border/60" data-slot="java-debugger">
      <div className="flex items-center gap-1 px-3 py-1.5">
        <span className="mr-auto text-xs font-medium">
          {t('javaTooling.debug.title', 'Debugger')}
        </span>
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label={t('javaTooling.debug.resume', 'Resume')}
          disabled={!paused}
          onClick={() => void debug.resume()}
        >
          <Play />
        </Button>
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label={t('javaTooling.debug.stepOver', 'Step over')}
          disabled={!paused}
          onClick={() => step('over')}
        >
          <Redo2 />
        </Button>
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label={t('javaTooling.debug.stepInto', 'Step into')}
          disabled={!paused}
          onClick={() => step('into')}
        >
          <ArrowDown />
        </Button>
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label={t('javaTooling.debug.stepOut', 'Step out')}
          disabled={!paused}
          onClick={() => step('out')}
        >
          <ArrowUp />
        </Button>
      </div>
      <div className="px-3 pb-1 text-[11px] text-muted-foreground">
        {view.location
          ? `${view.location.sourceName}:${view.location.line} · ${view.location.className}.${view.location.methodName}`
          : t('javaTooling.debug.running', 'Running…')}
      </div>
      {paused ? (
        <div className="grid min-h-0 flex-1 grid-cols-2 gap-1 px-2 pb-2">
          <div className="scrollbar-sleek min-h-0 overflow-auto rounded-md border border-border/60">
            {view.threads.map((thread) => (
              <button
                key={thread.id}
                type="button"
                className={cn(
                  'flex w-full items-center gap-1 px-1.5 py-1 text-left text-[11px] hover:bg-accent',
                  thread.id === view.selectedThreadId && 'bg-accent'
                )}
                onClick={() => void debug.selectThread(thread.id)}
              >
                <span className="truncate">{thread.name}</span>
              </button>
            ))}
          </div>
          <div className="scrollbar-sleek min-h-0 overflow-auto rounded-md border border-border/60">
            {view.frames.map((frame) => (
              <button
                key={frame.index}
                type="button"
                className={cn(
                  'flex w-full flex-col px-1.5 py-1 text-left text-[11px] hover:bg-accent',
                  frame.index === view.selectedFrameIndex && 'bg-accent'
                )}
                onClick={() => void debug.selectFrame(frame.index)}
              >
                <span className="truncate">
                  {frame.className}.{frame.methodName}
                </span>
                <span className="truncate text-muted-foreground">
                  {frame.sourceName}:{frame.line}
                </span>
              </button>
            ))}
          </div>
          <div className="scrollbar-sleek col-span-2 min-h-0 overflow-auto rounded-md border border-border/60">
            {view.variables.length === 0 ? (
              <div className="px-2 py-2 text-[11px] text-muted-foreground">
                {t('javaTooling.debug.noVariables', 'No local variables in this frame.')}
              </div>
            ) : (
              view.variables.map((variable) => (
                <div
                  key={`${variable.name}:${variable.typeName}`}
                  className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,2fr)] gap-2 px-2 py-1 font-mono text-[11px]"
                >
                  <span className="truncate">{variable.name}</span>
                  <span className="truncate text-muted-foreground">{variable.typeName}</span>
                  <span className="truncate">{variable.value}</span>
                </div>
              ))
            )}
          </div>
        </div>
      ) : null}
    </div>
  )
}
