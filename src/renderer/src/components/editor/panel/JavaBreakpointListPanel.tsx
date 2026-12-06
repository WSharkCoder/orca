import { useMemo, useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import type { JavaBreakpoint } from '../../../../../shared/java-tooling/debug/java-debug-protocol'
import { IdeaIcon, type IdeaIconName } from '@/components/icons/IdeaIcon'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { breakpointKey, fileName, isExceptionBreakpoint } from './java-breakpoint-model'

function GroupHeader({
  icon,
  label,
  items,
  expanded,
  onToggleExpanded,
  onEnabledChange
}: {
  icon: IdeaIconName
  label: string
  items: JavaBreakpoint[]
  expanded: boolean
  onToggleExpanded: () => void
  onEnabledChange: (breakpoint: JavaBreakpoint, enabled: boolean) => void
}): React.JSX.Element {
  const t = useTranslate()
  const allEnabled = items.length > 0 && items.every((item) => item.enabled)
  return (
    <div className="flex h-7 items-center gap-1.5 px-2 text-[10px] font-medium text-muted-foreground">
      <button
        type="button"
        className="flex size-4 items-center justify-center text-[9px] text-muted-foreground/70"
        aria-label={
          expanded
            ? t('javaTooling.debug.collapseGroup', 'Collapse group')
            : t('javaTooling.debug.expandGroup', 'Expand group')
        }
        onClick={onToggleExpanded}
      >
        {expanded ? '▾' : '▸'}
      </button>
      <input
        type="checkbox"
        checked={allEnabled}
        disabled={items.length === 0}
        aria-label={label}
        className="size-2.5 accent-[var(--theme-accent)]"
        onChange={(event) => {
          for (const item of items) {
            onEnabledChange(item, event.target.checked)
          }
        }}
      />
      <IdeaIcon name={icon} size={11} />
      <button
        type="button"
        className="min-w-0 flex-1 truncate text-left"
        onClick={onToggleExpanded}
      >
        {label}
      </button>
      <span className="text-[9px] text-muted-foreground/60">{items.length}</span>
    </div>
  )
}

export function JavaBreakpointListPanel({
  breakpoints,
  selectedKey,
  selected,
  muted,
  cursorAvailable,
  onSelect,
  onEnabledChange,
  onRemoveSelected,
  onAddLine,
  onAddMethod,
  onAddException,
  onToggleMute,
  onRevealSelected
}: {
  breakpoints: JavaBreakpoint[]
  selectedKey: string | null
  selected: JavaBreakpoint | null
  muted: boolean
  cursorAvailable: boolean
  onSelect: (key: string) => void
  onEnabledChange: (breakpoint: JavaBreakpoint, enabled: boolean) => void
  onRemoveSelected: () => void
  onAddLine: () => void
  onAddMethod: () => void
  onAddException: () => void
  onToggleMute: () => void
  onRevealSelected: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    line: true,
    method: true,
    exception: true
  })
  const lineBreakpoints = breakpoints.filter((item) => (item.kind ?? 'line') === 'line')
  const methodBreakpoints = breakpoints.filter((item) => item.kind === 'method')
  const exceptionBreakpoints = breakpoints.filter(isExceptionBreakpoint)
  const lineGroups = useMemo(() => {
    const byFile = new Map<string, JavaBreakpoint[]>()
    for (const breakpoint of lineBreakpoints) {
      const list = byFile.get(breakpoint.filePath) ?? []
      list.push(breakpoint)
      byFile.set(breakpoint.filePath, list)
    }
    return [...byFile.entries()]
      .map(([filePath, items]) => ({
        key: filePath,
        label: fileName(filePath),
        items: [...items].sort((left, right) => left.line - right.line)
      }))
      .sort((left, right) => left.key.localeCompare(right.key))
  }, [lineBreakpoints])
  const methodGroups = useMemo(() => {
    const byClass = new Map<string, JavaBreakpoint[]>()
    for (const breakpoint of methodBreakpoints) {
      const className =
        breakpoint.className || t('javaTooling.debug.topLevelFunctions', 'Top-level functions')
      const list = byClass.get(className) ?? []
      list.push(breakpoint)
      byClass.set(className, list)
    }
    return [...byClass.entries()]
      .map(([className, items]) => ({
        key: className,
        label: className,
        items: [...items].sort((left, right) =>
          (left.methodName ?? '').localeCompare(right.methodName ?? '')
        )
      }))
      .sort((left, right) => left.key.localeCompare(right.key))
  }, [methodBreakpoints, t])
  const toggleExpanded = (key: string): void =>
    setExpanded((current) => ({ ...current, [key]: !current[key] }))

  const row = (
    breakpoint: JavaBreakpoint,
    icon: React.ReactNode,
    label: string
  ): React.JSX.Element => {
    const key = breakpointKey(breakpoint)
    return (
      <button
        key={key}
        type="button"
        onClick={() => onSelect(key)}
        className={cn(
          'flex h-7 w-full items-center gap-2 px-3 pl-10 text-left text-[10px] hover:bg-accent/50',
          key === selectedKey && 'bg-accent text-foreground'
        )}
      >
        <input
          type="checkbox"
          checked={breakpoint.enabled}
          aria-label={t('javaTooling.debug.enabled', 'Enabled')}
          className="size-2.5 accent-[var(--theme-accent)]"
          onClick={(event) => event.stopPropagation()}
          onChange={(event) => onEnabledChange(breakpoint, event.target.checked)}
        />
        {icon}
        <span className="truncate font-mono text-muted-foreground">{label}</span>
      </button>
    )
  }

  return (
    <aside className="flex w-[340px] shrink-0 flex-col border-r border-border/70 bg-background/30">
      <div className="flex h-9 shrink-0 items-center gap-0.5 border-b border-border/60 px-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label={t('javaTooling.debug.addBreakpoint', 'Add breakpoint')}
              title={t('javaTooling.debug.addBreakpoint', 'Add breakpoint')}
            >
              <Plus className="size-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-60">
            <DropdownMenuItem disabled={!cursorAvailable} onSelect={onAddLine}>
              {t('javaTooling.debug.addLineBreakpoint', 'Line breakpoint at caret')}
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!cursorAvailable} onSelect={onAddMethod}>
              {t('javaTooling.debug.addMethodBreakpoint', 'Method breakpoint at caret')}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onAddException}>
              {t('javaTooling.debug.addExceptionBreakpoint', 'Any exception breakpoint')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label={t('javaTooling.debug.removeBreakpoint', 'Remove breakpoint')}
          title={t('javaTooling.debug.removeBreakpoint', 'Remove breakpoint')}
          disabled={!selected}
          onClick={onRemoveSelected}
        >
          <Minus className="size-3.5" />
        </Button>
        <span className="mx-1 h-4 w-px bg-border" />
        <Button
          size="icon-xs"
          variant={muted ? 'secondary' : 'ghost'}
          aria-label={
            muted
              ? t('javaTooling.debug.unmuteBreakpoints', 'Unmute breakpoints')
              : t('javaTooling.debug.muteBreakpoints', 'Mute breakpoints')
          }
          title={
            muted
              ? t('javaTooling.debug.unmuteBreakpoints', 'Unmute breakpoints')
              : t('javaTooling.debug.muteBreakpoints', 'Mute breakpoints')
          }
          onClick={onToggleMute}
        >
          <IdeaIcon name="muteBreakpoints" size={14} />
        </Button>
        <button
          type="button"
          className="ml-auto flex h-6 items-center gap-1.5 rounded px-1.5 text-[10px] text-muted-foreground hover:bg-accent hover:text-foreground"
          onClick={onRevealSelected}
          disabled={!selected || isExceptionBreakpoint(selected)}
        >
          {t('javaTooling.debug.goToSource', 'Go to source')}
        </button>
      </div>
      <div className="scrollbar-sleek min-h-0 flex-1 overflow-auto py-1">
        <GroupHeader
          icon="breakpoint"
          label={t('javaTooling.debug.lineBreakpointGroup', 'Java Line Breakpoints')}
          items={lineBreakpoints}
          expanded={expanded.line !== false}
          onToggleExpanded={() => toggleExpanded('line')}
          onEnabledChange={onEnabledChange}
        />
        {expanded.line !== false ? (
          lineGroups.length === 0 ? (
            <div className="px-3 py-1.5 pl-10 text-[9px] text-muted-foreground/70">
              {t('javaTooling.debug.noLineBreakpoints', 'No line breakpoints')}
            </div>
          ) : (
            lineGroups.map((group) => (
              <div key={group.key}>
                <div className="flex h-6 items-center gap-1.5 px-3 pl-7 text-[9px] text-muted-foreground/80">
                  <span className="truncate">{group.label}</span>
                  <span className="ml-auto text-[8px] text-muted-foreground/50">
                    {group.items.length}
                  </span>
                </div>
                {group.items.map((breakpoint) =>
                  row(
                    breakpoint,
                    <span
                      className={cn(
                        'size-2 rounded-full bg-destructive',
                        (!breakpoint.enabled || muted) && 'opacity-40'
                      )}
                    />,
                    `${t('javaTooling.debug.line', 'line')} ${breakpoint.line}`
                  )
                )}
              </div>
            ))
          )
        ) : null}

        <GroupHeader
          icon="methodBreakpoint"
          label={t('javaTooling.debug.methodBreakpointGroup', 'Java Method Breakpoints')}
          items={methodBreakpoints}
          expanded={expanded.method !== false}
          onToggleExpanded={() => toggleExpanded('method')}
          onEnabledChange={onEnabledChange}
        />
        {expanded.method !== false ? (
          methodGroups.length === 0 ? (
            <div className="px-3 py-1.5 pl-10 text-[9px] text-muted-foreground/70">
              {t('javaTooling.debug.noMethodBreakpoints', 'No method breakpoints')}
            </div>
          ) : (
            methodGroups.map((group) => (
              <div key={group.key}>
                <div className="flex h-6 items-center gap-1.5 px-3 pl-7 text-[9px] text-muted-foreground/80">
                  <span className="truncate font-mono">{group.label}</span>
                </div>
                {group.items.map((breakpoint) =>
                  row(
                    breakpoint,
                    <IdeaIcon name="methodBreakpoint" size={11} />,
                    `${breakpoint.methodName ?? ''}()`
                  )
                )}
              </div>
            ))
          )
        ) : null}

        <GroupHeader
          icon="exceptionBreakpoint"
          label={t('javaTooling.debug.exceptionGroup', 'Java Exception Breakpoints')}
          items={exceptionBreakpoints}
          expanded={expanded.exception !== false}
          onToggleExpanded={() => toggleExpanded('exception')}
          onEnabledChange={onEnabledChange}
        />
        {expanded.exception !== false ? (
          exceptionBreakpoints.length === 0 ? (
            <div className="px-3 py-1.5 pl-10 text-[9px] text-muted-foreground/70">
              {t('javaTooling.debug.noExceptionBreakpoints', 'No exception breakpoints')}
            </div>
          ) : (
            exceptionBreakpoints.map((breakpoint) =>
              row(
                breakpoint,
                <IdeaIcon name="exceptionBreakpoint" size={11} />,
                t('javaTooling.debug.anyException', 'Any exception')
              )
            )
          )
        ) : null}
      </div>
    </aside>
  )
}
