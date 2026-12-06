import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import type { JavaBreakpoint } from '../../../../../shared/java-tooling/debug/java-debug-protocol'
import { useAppStore } from '@/store'
import { IdeaIcon } from '@/components/icons/IdeaIcon'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogTitle
} from '@/components/ui/dialog'
import { useTranslate } from '@/i18n/use-translate'
import { useJavaTooling } from '@/components/right-sidebar/java-tooling/java-tooling-context'
import { methodBreakpointAtCursor } from './java-breakpoint-target'
import {
  NO_BREAKPOINTS,
  breakpointKey,
  fileName,
  isExceptionBreakpoint,
  revealBreakpoint
} from './java-breakpoint-model'
import { JavaBreakpointDetails } from './JavaBreakpointDetails'
import { JavaBreakpointListPanel } from './JavaBreakpointListPanel'

export function JavaBreakpointsDialog({
  open,
  onOpenChange
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}): React.JSX.Element {
  const t = useTranslate()
  const panel = useJavaTooling()
  const worktreeId = panel.worktreeId
  const storedBreakpoints = useAppStore((state) =>
    worktreeId ? state.javaBreakpointsByWorktree[worktreeId] : undefined
  )
  const breakpoints = storedBreakpoints ?? NO_BREAKPOINTS
  const cursor = useAppStore(
    (state) => (worktreeId && state.javaEditorCursorByWorktree[worktreeId]) || null
  )
  const setBreakpoints = useAppStore((state) => state.setJavaBreakpoints)
  const setEnabled = useAppStore((state) => state.setJavaBreakpointEnabled)
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const selected =
    breakpoints.find((breakpoint) => breakpointKey(breakpoint) === selectedKey) ?? null

  useEffect(() => {
    if (!open) {
      return
    }
    if (selectedKey && breakpoints.some((item) => breakpointKey(item) === selectedKey)) {
      return
    }
    setSelectedKey(breakpoints[0] ? breakpointKey(breakpoints[0]) : null)
  }, [breakpoints, open, selectedKey])

  const select = (breakpoint: JavaBreakpoint): void => {
    setSelectedKey(breakpointKey(breakpoint))
  }

  const add = (breakpoint: JavaBreakpoint): void => {
    if (!worktreeId) {
      return
    }
    setBreakpoints(worktreeId, [...breakpoints, breakpoint])
    select(breakpoint)
  }

  const revealAndClose = (breakpoint: JavaBreakpoint): void => {
    revealBreakpoint(breakpoint)
    onOpenChange(false)
  }

  const remove = (breakpoint: JavaBreakpoint): void => {
    if (!worktreeId) {
      return
    }
    setBreakpoints(
      worktreeId,
      breakpoints.filter((item) => breakpointKey(item) !== breakpointKey(breakpoint))
    )
  }

  const addAtCursor = (): void => {
    if (!worktreeId || !cursor) {
      return
    }
    const existing = breakpoints.find(
      (item) =>
        (item.kind ?? 'line') === 'line' &&
        item.filePath === cursor.filePath &&
        item.line === cursor.line
    )
    if (existing) {
      select(existing)
      return
    }
    add({
      kind: 'line',
      filePath: cursor.filePath,
      line: cursor.line,
      sourceName: fileName(cursor.filePath),
      enabled: true
    })
  }

  const addMethodAtCursor = async (): Promise<void> => {
    if (!worktreeId || !cursor) {
      return
    }
    const target = await methodBreakpointAtCursor({
      worktreeId,
      rootPath: panel.rootPath,
      filePath: cursor.filePath,
      line: cursor.line
    })
    if (!target) {
      toast.error(
        t('javaTooling.debug.methodBreakpointMissing', 'Place the caret inside a method first.')
      )
      return
    }
    const existing = breakpoints.find(
      (item) =>
        item.kind === 'method' &&
        item.filePath === cursor.filePath &&
        item.methodName === target.methodName
    )
    if (existing) {
      select(existing)
      return
    }
    add({
      kind: 'method',
      filePath: cursor.filePath,
      line: target.line,
      sourceName: fileName(cursor.filePath),
      className: target.className,
      methodName: target.methodName,
      enabled: true
    })
  }

  const addAnyException = (): void => {
    const existing = breakpoints.find(isExceptionBreakpoint)
    if (existing) {
      select(existing)
      return
    }
    add({
      kind: 'exception',
      filePath: '',
      line: 0,
      sourceName: '',
      enabled: true,
      caught: true,
      uncaught: true
    })
  }

  const updateFlags = (
    breakpoint: JavaBreakpoint,
    flags: { caught?: boolean; uncaught?: boolean }
  ): void => {
    if (!worktreeId) {
      return
    }
    setBreakpoints(
      worktreeId,
      breakpoints.map((item) =>
        breakpointKey(item) === breakpointKey(breakpoint) ? { ...item, ...flags } : item
      )
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        size="flush"
        showCloseButton={false}
        className="flex flex-col overflow-hidden sm:max-w-[calc(100vw-2rem)]"
        style={{
          width: 'min(880px, calc(100vw - 2rem))',
          height: 'min(560px, calc(100vh - 2rem))'
        }}
      >
        <div className="flex h-11 shrink-0 items-center gap-2 border-b border-border px-4">
          <IdeaIcon name="viewBreakpoints" size={16} />
          <DialogTitle size="compact">
            {t('javaTooling.debug.breakpointsTitle', 'Breakpoints')}
          </DialogTitle>
          <DialogClose asChild>
            <Button
              size="icon-xs"
              variant="ghost"
              className="ml-auto"
              aria-label={t('javaTooling.debug.dialogClose', 'Close')}
            >
              <span aria-hidden>✕</span>
            </Button>
          </DialogClose>
        </div>
        <div className="flex min-h-0 flex-1">
          <JavaBreakpointListPanel
            breakpoints={breakpoints}
            selectedKey={selectedKey}
            selected={selected}
            muted={panel.debug.muted}
            cursorAvailable={Boolean(cursor)}
            onSelect={setSelectedKey}
            onEnabledChange={(breakpoint, enabled) =>
              worktreeId && setEnabled(worktreeId, breakpoint, enabled)
            }
            onRemoveSelected={() => selected && remove(selected)}
            onAddLine={addAtCursor}
            onAddMethod={() => void addMethodAtCursor()}
            onAddException={addAnyException}
            onToggleMute={() => void panel.debug.setMuted(!panel.debug.muted)}
            onRevealSelected={() => selected && revealAndClose(selected)}
          />
          <section className="flex min-w-0 flex-1 flex-col">
            {selected ? (
              <JavaBreakpointDetails
                breakpoint={selected}
                rootPath={panel.rootPath}
                onRemove={() => remove(selected)}
                onReveal={() => revealAndClose(selected)}
                onEnabledChange={(enabled) =>
                  worktreeId && setEnabled(worktreeId, selected, enabled)
                }
                onFlagsChange={(flags) => updateFlags(selected, flags)}
              />
            ) : (
              <div className="flex h-full items-center justify-center px-6 text-center text-[10px] text-muted-foreground">
                {t(
                  'javaTooling.debug.selectBreakpoint',
                  'Select a breakpoint to inspect it, or add one at the editor caret.'
                )}
              </div>
            )}
          </section>
        </div>
        <DialogFooter variant="bar" className="justify-between">
          <span className="text-[9px] text-muted-foreground">
            {t('javaTooling.debug.breakpointCount', '{{count}} breakpoints', {
              count: breakpoints.length
            })}
          </span>
          <DialogClose asChild>
            <Button size="sm">{t('javaTooling.debug.done', 'Done')}</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
