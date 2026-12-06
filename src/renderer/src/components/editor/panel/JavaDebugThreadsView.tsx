import { useState } from 'react'
import { ChevronDown, ChevronRight, Search } from 'lucide-react'
import type {
  JavaDebugFrame,
  JavaDebugThread,
  JavaDebugVariable
} from '../../../../../shared/java-tooling/debug/java-debug-protocol'
import { IdeaIcon } from '@/components/icons/IdeaIcon'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'

function displayValue(value: string): string {
  const reference = /^([\w.$]+) @(\d+)$/.exec(value)
  if (!reference) {
    return value
  }
  return `{${reference[1].split('.').at(-1)}#${reference[2]}}`
}

function typeBadge(typeName: string): { label: string; className: string } {
  if (typeName === 'String' || typeName === 'java.lang.String') {
    return { label: 'S', className: 'bg-status-warning-background text-status-warning' }
  }
  if (/^(boolean|byte|char|short|int|long|float|double)$/.test(typeName)) {
    return { label: '#', className: 'bg-accent/40 text-foreground' }
  }
  return { label: 'C', className: 'bg-theme-accent/15 text-theme-accent' }
}

export function JavaDebugThreadsView({
  frames,
  variables,
  selectedFrameIndex,
  selectedThread,
  onSelectFrame,
  onEvaluate,
  onDropFrame,
  onCopy
}: {
  frames: JavaDebugFrame[]
  variables: JavaDebugVariable[]
  selectedFrameIndex: number
  selectedThread: JavaDebugThread | undefined
  onSelectFrame: (frameIndex: number) => void
  onEvaluate: () => void
  onDropFrame: () => void
  onCopy: (text: string, label: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [showHidden, setShowHidden] = useState(false)
  const selected = frames.find((frame) => frame.index === selectedFrameIndex) ?? frames[0]
  const hidden = frames.filter((frame) => frame.index !== selected?.index)
  const copyVariables = (): void => {
    onCopy(
      variables.map((variable) => `${variable.name} = ${displayValue(variable.value)}`).join('\n'),
      t('javaTooling.debug.variablesLower', 'variables')
    )
  }

  return (
    <div className="flex h-full min-h-0">
      <div className="scrollbar-sleek flex w-[39%] min-w-[220px] max-w-[360px] shrink-0 flex-col overflow-auto border-r border-border/60 bg-background/40">
        <div className="flex h-7 shrink-0 items-center gap-1.5 border-b border-border/60 px-2 text-[10px] text-muted-foreground">
          <span className="size-1.5 rounded-full bg-status-success" />
          <span className="min-w-0 flex-1 truncate">
            {selectedThread?.name ?? t('javaTooling.debug.mainThread', 'main')}
          </span>
          <span className="rounded border border-status-success-border px-1 text-[8px] uppercase tracking-wide text-status-success">
            {t('javaTooling.debug.runningShort', 'Running')}
          </span>
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={t('javaTooling.debug.dropFrame', 'Drop Frame')}
            title={t('javaTooling.debug.dropFrame', 'Drop Frame')}
            disabled={selectedFrameIndex <= 0}
            onClick={onDropFrame}
          >
            <IdeaIcon name="popFrame" size={12} />
          </Button>
          <Search className="size-2.5" />
        </div>
        {selected ? (
          <button
            type="button"
            className="mx-1 mt-1 flex items-start gap-1.5 rounded bg-accent px-2 py-1.5 text-left"
            onClick={() => onSelectFrame(selected.index)}
          >
            <ChevronRight className="mt-0.5 size-3 shrink-0 text-theme-accent" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[10px] text-foreground">
                {selected.methodName}:<b>{selected.line}</b> {selected.className.split('.').at(-1)}
              </span>
              <span className="mt-0.5 block truncate text-[9px] text-muted-foreground">
                {selected.className}
              </span>
            </span>
          </button>
        ) : (
          <div className="px-2 py-2 text-[10px] text-muted-foreground">
            {t('javaTooling.debug.noFrames', 'No frames available.')}
          </div>
        )}
        {hidden.length > 0 ? (
          <button
            type="button"
            className="flex h-7 shrink-0 items-center gap-1.5 border-b border-border/60 px-2 text-left text-[9px] text-muted-foreground hover:bg-accent/40"
            onClick={() => setShowHidden((current) => !current)}
          >
            {showHidden ? (
              <ChevronDown className="size-2.5" />
            ) : (
              <ChevronRight className="size-2.5" />
            )}
            {t('javaTooling.debug.hiddenFrames', '{{count}} hidden frames', {
              count: hidden.length
            })}
          </button>
        ) : null}
        {showHidden
          ? hidden.map((frame) => (
              <button
                key={frame.index}
                type="button"
                className={cn(
                  'flex flex-col items-start rounded px-2 py-1 text-left text-[10px] hover:bg-accent',
                  frame.index === selectedFrameIndex && 'bg-accent'
                )}
                onClick={() => onSelectFrame(frame.index)}
              >
                <span className="max-w-full truncate text-foreground">
                  {frame.className}.{frame.methodName}
                </span>
                <span className="max-w-full truncate text-muted-foreground">
                  {frame.sourceName}:{frame.line}
                </span>
              </button>
            ))
          : null}
        <div className="mt-auto flex h-6 shrink-0 items-center border-t border-border/60 px-2 text-[9px] text-muted-foreground">
          {t('javaTooling.debug.selectFrameHint', 'Select a frame to inspect its variables')}
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col bg-background/30">
        <div className="flex h-7 shrink-0 items-center gap-1.5 border-b border-border/60 px-2 text-[9px] text-muted-foreground">
          <button
            type="button"
            className="flex h-5 items-center gap-1.5 rounded px-1 hover:bg-accent hover:text-foreground"
            onClick={onEvaluate}
            title={t('javaTooling.debug.evaluateShortcutTitle', 'Evaluate expression (⌥F8)')}
          >
            <span className="rounded bg-accent px-1 text-[8px] font-medium text-foreground">
              {t('javaTooling.debug.fx', 'fx')}
            </span>
            <span className="truncate">
              {t('javaTooling.debug.evaluate', 'Evaluate expression (⌥F8)')}
            </span>
          </button>
          <span className="ml-auto shrink-0 rounded border border-border/60 px-1 text-[8px] text-muted-foreground">
            {t('javaTooling.debug.jdiEvaluator', 'JDI')}
          </span>
        </div>
        <div className="flex h-6 shrink-0 items-center gap-1.5 border-b border-border/60 px-2 text-[9px] uppercase tracking-wide text-muted-foreground">
          <span>{t('javaTooling.debug.variables', 'Variables')}</span>
          <span className="text-muted-foreground/50">{variables.length}</span>
          <Button
            size="icon-xs"
            variant="ghost"
            className="ml-auto"
            aria-label={t('javaTooling.debug.copyVariables', 'Copy variables')}
            title={t('javaTooling.debug.copyVariables', 'Copy variables')}
            disabled={variables.length === 0}
            onClick={copyVariables}
          >
            <IdeaIcon name="copy" size={11} />
          </Button>
        </div>
        <div className="scrollbar-sleek min-h-0 flex-1 overflow-auto">
          {variables.length === 0 ? (
            <div className="px-2 py-2 text-[10px] text-muted-foreground">
              {t('javaTooling.debug.noVariables', 'No local variables in this frame.')}
            </div>
          ) : (
            variables.map((variable) => {
              const badge = typeBadge(variable.typeName)
              return (
                <div
                  key={`${variable.name}:${variable.typeName}`}
                  className="group grid grid-cols-[13px_minmax(0,1fr)_auto] items-center gap-1.5 px-2 py-1 font-mono text-[10px] hover:bg-accent/40"
                >
                  <span
                    className={cn(
                      'flex size-3 items-center justify-center rounded text-[7px] font-bold',
                      badge.className
                    )}
                  >
                    {badge.label}
                  </span>
                  <span className="min-w-0 truncate text-foreground">
                    <span className="text-foreground/90">{variable.name}</span>
                    <span className="text-muted-foreground/60"> = </span>
                    <span className="text-muted-foreground" title={variable.typeName}>
                      {displayValue(variable.value)}
                    </span>
                  </span>
                  <button
                    type="button"
                    className="opacity-0 group-hover:opacity-100"
                    aria-label={t('javaTooling.debug.copyVariable', 'Copy variable')}
                    onClick={() =>
                      onCopy(`${variable.name} = ${displayValue(variable.value)}`, variable.name)
                    }
                  >
                    <IdeaIcon name="copy" size={11} />
                  </button>
                </div>
              )
            })
          )}
        </div>
        <div className="flex h-6 shrink-0 items-center border-t border-border/60 px-2 text-[9px] text-muted-foreground">
          {t(
            'javaTooling.debug.variablesHint',
            'Frame values update when you select another frame'
          )}
        </div>
      </div>
    </div>
  )
}
