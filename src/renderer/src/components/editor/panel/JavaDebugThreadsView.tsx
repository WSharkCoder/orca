import { useRef, useState } from 'react'
import { ChevronDown, ChevronRight, Copy, Filter, Pause, Play } from 'lucide-react'
import type {
  JavaDebugFrame,
  JavaDebugThread,
  JavaDebugVariable
} from '../../../../../shared/java-tooling/debug/java-debug-protocol'
import { IdeaIcon } from '@/components/icons/IdeaIcon'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { isLibraryFrame } from '../../right-sidebar/java-tooling/java-debug-frame-filter'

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

function splitClassName(className: string): { simpleName: string; packageName: string } {
  const separator = className.lastIndexOf('.')
  return separator === -1
    ? { simpleName: className, packageName: '' }
    : {
        simpleName: className.slice(separator + 1),
        packageName: className.slice(0, separator)
      }
}

function methodLabel(frame: JavaDebugFrame): string {
  return frame.methodName === '<init>'
    ? (frame.className.split('.').at(-1) ?? frame.methodName)
    : frame.methodName
}

function threadLabel(thread: JavaDebugThread): string {
  const group = thread.groupName ? ` in group "${thread.groupName}"` : ''
  return `"${thread.name}"@${thread.id}${group}: ${thread.status}`
}

function ThreadStatusIcon({ suspended }: { suspended: boolean }): React.JSX.Element {
  return suspended ? (
    <Pause className="size-2.5 shrink-0 fill-status-warning text-status-warning" />
  ) : (
    <Play className="size-2.5 shrink-0 fill-status-success text-status-success" />
  )
}

function FrameRow({
  frame,
  selected,
  onSelect
}: {
  frame: JavaDebugFrame
  selected: boolean
  onSelect: () => void
}): React.JSX.Element {
  const library = isLibraryFrame(frame)
  const { simpleName, packageName } = splitClassName(frame.className)
  return (
    <button
      type="button"
      title={`${frame.className}.${frame.methodName} (${frame.sourceName}:${frame.line})`}
      onClick={onSelect}
      className={cn(
        'flex h-[21px] w-full items-center px-2 text-left text-[10px] hover:bg-accent/50',
        selected && 'bg-accent text-foreground'
      )}
    >
      <span className="w-4 shrink-0" />
      <span className="min-w-0 truncate">
        <span
          className={cn(
            selected ? 'text-foreground' : library ? 'text-muted-foreground' : 'text-foreground/90'
          )}
        >
          {methodLabel(frame)}:{frame.line}, {simpleName}
        </span>
        {packageName ? (
          <span className="italic text-muted-foreground/70"> ({packageName})</span>
        ) : null}
      </span>
    </button>
  )
}

export function JavaDebugThreadsView({
  threads,
  frames,
  variables,
  selectedThreadId,
  selectedFrameIndex,
  onSelectThread,
  onSelectFrame,
  onEvaluate,
  onDropFrame,
  onCopy
}: {
  threads: JavaDebugThread[]
  frames: JavaDebugFrame[]
  variables: JavaDebugVariable[]
  selectedThreadId: number | null
  selectedFrameIndex: number
  onSelectThread: (threadId: number) => void
  onSelectFrame: (frameIndex: number) => void
  onEvaluate: () => void
  onDropFrame: () => void
  onCopy: (text: string, label: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  const [hideLibraries, setHideLibraries] = useState(true)
  const [framesWidth, setFramesWidth] = useState(360)
  const containerRef = useRef<HTMLDivElement>(null)
  const splitState = useRef<{ startX: number; startWidth: number } | null>(null)
  const selectedThread = threads.find((thread) => thread.id === selectedThreadId) ?? threads[0]
  type FrameListRow =
    | { kind: 'frame'; frame: JavaDebugFrame }
    | { kind: 'hidden'; count: number; anchor: number }
  const frameRows: FrameListRow[] = []
  if (hideLibraries) {
    let hidden = 0
    let anchor = 0
    frames.forEach((frame, index) => {
      if (index === 0 || !isLibraryFrame(frame)) {
        if (hidden > 0) {
          frameRows.push({ kind: 'hidden', count: hidden, anchor })
          hidden = 0
        }
        frameRows.push({ kind: 'frame', frame })
      } else {
        hidden += 1
        anchor = frame.index
      }
    })
    if (hidden > 0) {
      frameRows.push({ kind: 'hidden', count: hidden, anchor })
    }
  } else {
    frameRows.push(...frames.map((frame) => ({ kind: 'frame' as const, frame })))
  }
  const copyVariables = (): void => {
    onCopy(
      variables.map((variable) => `${variable.name} = ${displayValue(variable.value)}`).join('\n'),
      t('javaTooling.debug.variablesLower', 'variables')
    )
  }
  const beginSplit = (event: React.PointerEvent<HTMLDivElement>): void => {
    event.preventDefault()
    splitState.current = { startX: event.clientX, startWidth: framesWidth }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const moveSplit = (event: React.PointerEvent<HTMLDivElement>): void => {
    const start = splitState.current
    if (!start) {
      return
    }
    const total = containerRef.current?.getBoundingClientRect().width ?? 0
    const max = Math.max(220, total - 220)
    setFramesWidth(Math.min(Math.max(220, start.startWidth + event.clientX - start.startX), max))
  }
  const endSplit = (event: React.PointerEvent<HTMLDivElement>): void => {
    splitState.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  return (
    <div ref={containerRef} className="flex h-full min-h-0">
      <div
        className="flex min-w-[200px] max-w-[70%] shrink-0 flex-col border-r border-border/60 bg-background/40"
        style={{ width: framesWidth }}
      >
        <div className="flex h-7 shrink-0 items-center gap-0.5 border-b border-border/60 px-1">
          {selectedThread ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="flex h-6 min-w-0 flex-1 items-center gap-1.5 rounded px-1 text-left text-[10px] hover:bg-accent/50"
                  title={threadLabel(selectedThread)}
                >
                  <ThreadStatusIcon suspended={selectedThread.suspended} />
                  <span className="min-w-0 truncate text-foreground">
                    {threadLabel(selectedThread)}
                  </span>
                  <ChevronDown className="ml-auto size-3 shrink-0 text-muted-foreground" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-[380px] max-w-[70vw]">
                {threads.map((thread) => (
                  <DropdownMenuItem key={thread.id} onSelect={() => onSelectThread(thread.id)}>
                    <span className="flex min-w-0 items-center gap-1.5 text-[10px]">
                      <ThreadStatusIcon suspended={thread.suspended} />
                      <span className="truncate">{threadLabel(thread)}</span>
                    </span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <span className="px-1 text-[10px] text-muted-foreground">
              {t('javaTooling.debug.mainThread', 'main')}
            </span>
          )}
          <Button
            size="icon-xs"
            variant={hideLibraries ? 'secondary' : 'ghost'}
            aria-label={
              hideLibraries
                ? t('javaTooling.debug.showAllFrames', 'Show All Frames')
                : t('javaTooling.debug.hideLibraries', 'Hide Frames from Libraries')
            }
            title={
              hideLibraries
                ? t('javaTooling.debug.showAllFrames', 'Show All Frames')
                : t('javaTooling.debug.hideLibraries', 'Hide Frames from Libraries')
            }
            onClick={() => setHideLibraries((current) => !current)}
          >
            <Filter className="size-3" />
          </Button>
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
        </div>
        <div className="scrollbar-sleek min-h-0 flex-1 overflow-auto py-0.5">
          {frames.length === 0 ? (
            <div className="px-2 py-2 text-[10px] text-muted-foreground">
              {t('javaTooling.debug.noFrames', 'No frames available.')}
            </div>
          ) : (
            frameRows.map((row) =>
              row.kind === 'frame' ? (
                <FrameRow
                  key={`frame:${row.frame.index}`}
                  frame={row.frame}
                  selected={row.frame.index === selectedFrameIndex}
                  onSelect={() => onSelectFrame(row.frame.index)}
                />
              ) : (
                <button
                  key={`hidden:${row.anchor}`}
                  type="button"
                  className="flex h-[21px] w-full items-center px-2 text-left text-[10px] text-muted-foreground hover:bg-accent/40"
                  onClick={() => setHideLibraries(false)}
                >
                  <span className="w-4 shrink-0" />
                  {t('javaTooling.debug.hiddenFrames', '{{count}} hidden frames', {
                    count: row.count
                  })}
                </button>
              )
            )
          )}
        </div>
        <div className="flex h-6 shrink-0 items-center border-t border-border/60 px-2 text-[9px] text-muted-foreground">
          {t('javaTooling.debug.selectFrameHint', 'Select a frame to inspect its variables')}
        </div>
      </div>

      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t('javaTooling.debug.resizePanes', 'Resize frames pane')}
        title={t('javaTooling.debug.resizePanes', 'Resize frames pane')}
        className="relative z-10 -mx-0.5 w-1 shrink-0 cursor-col-resize touch-none transition-colors hover:bg-ring/20 active:bg-ring/30"
        onPointerDown={beginSplit}
        onPointerMove={moveSplit}
        onPointerUp={endSplit}
        onPointerCancel={endSplit}
        onDoubleClick={() => setFramesWidth(360)}
      />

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
                  className="group flex h-6 items-center gap-1.5 px-2 font-mono text-[10px] hover:bg-accent/40"
                >
                  <ChevronRight className="size-2.5 shrink-0 text-transparent" />
                  <span
                    className={cn(
                      'flex size-3 shrink-0 items-center justify-center rounded text-[7px] font-bold',
                      badge.className
                    )}
                  >
                    {badge.label}
                  </span>
                  <span
                    className="min-w-0 truncate"
                    title={`${variable.typeName} · ${variable.value}`}
                  >
                    <span className="text-foreground">{variable.name}</span>
                    <span className="text-muted-foreground/60"> = </span>
                    <span className="text-muted-foreground">{displayValue(variable.value)}</span>
                  </span>
                  <button
                    type="button"
                    className="ml-auto opacity-0 group-hover:opacity-100"
                    aria-label={t('javaTooling.debug.copyVariable', 'Copy variable')}
                    onClick={() =>
                      onCopy(`${variable.name} = ${displayValue(variable.value)}`, variable.name)
                    }
                  >
                    <Copy className="size-3 text-muted-foreground" />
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
