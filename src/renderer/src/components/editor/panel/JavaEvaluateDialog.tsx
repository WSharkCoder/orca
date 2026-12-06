import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Loader2, X } from 'lucide-react'
import { IdeaIcon } from '@/components/icons/IdeaIcon'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { ImeTextarea } from '@/lib/text-input/ime/ime-text-field'

type EvaluateOutcome = { result: { value: string; typeName: string } } | { error: string }

async function runEvaluate(
  onEvaluate: (expression: string) => Promise<{ value: string; typeName: string }>,
  expression: string
): Promise<EvaluateOutcome> {
  try {
    return { result: await onEvaluate(expression) }
  } catch (failure) {
    return { error: failure instanceof Error ? failure.message : String(failure) }
  }
}

function EvaluateDialogBody({
  frameLabel,
  onEvaluate,
  onClose
}: {
  frameLabel: string | null
  onEvaluate: (expression: string) => Promise<{ value: string; typeName: string }>
  onClose: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [expression, setExpression] = useState('')
  const [result, setResult] = useState<{ value: string; typeName: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [history, setHistory] = useState<string[]>([])
  const [position, setPosition] = useState(() => ({
    x: Math.round(Math.max(16, window.innerWidth / 2 - 310)),
    y: Math.round(Math.max(72, window.innerHeight * 0.28))
  }))
  const drag = useRef<{ dx: number; dy: number } | null>(null)

  const evaluate = async (): Promise<void> => {
    const trimmed = expression.trim()
    if (!trimmed || busy) {
      return
    }
    setBusy(true)
    setError(null)
    const outcome = await runEvaluate(onEvaluate, trimmed)
    if ('error' in outcome) {
      setResult(null)
      setError(outcome.error)
    } else {
      setResult(outcome.result)
      setHistory((current) =>
        [trimmed, ...current.filter((entry) => entry !== trimmed)].slice(0, 5)
      )
    }
    setBusy(false)
  }

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label={t('javaTooling.debug.evaluateTitle', 'Evaluate Expression')}
      className="fixed z-[80] flex max-h-[calc(100vh-4rem)] w-[620px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-lg border border-floating-border bg-dialog-surface text-foreground shadow-[0_24px_72px_rgba(0,0,0,0.45)]"
      style={{ left: position.x, top: position.y }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          onClose()
        }
      }}
    >
      <div
        className="flex h-11 shrink-0 cursor-move items-center gap-2 border-b border-border px-4"
        onPointerDown={(event) => {
          if (event.target instanceof HTMLElement && event.target.closest('button')) {
            return
          }
          drag.current = { dx: event.clientX - position.x, dy: event.clientY - position.y }
          event.currentTarget.setPointerCapture(event.pointerId)
        }}
        onPointerMove={(event) => {
          if (!drag.current) {
            return
          }
          setPosition({
            x: Math.min(
              Math.max(8, event.clientX - drag.current.dx),
              Math.max(8, window.innerWidth - 320)
            ),
            y: Math.min(
              Math.max(8, event.clientY - drag.current.dy),
              Math.max(8, window.innerHeight - 160)
            )
          })
        }}
        onPointerUp={() => {
          drag.current = null
        }}
      >
        <IdeaIcon name="evaluate" size={16} />
        <h2 className="text-sm font-semibold">
          {t('javaTooling.debug.evaluateTitle', 'Evaluate Expression')}
        </h2>
        <Button
          size="icon-xs"
          variant="ghost"
          className="ml-auto"
          aria-label={t('javaTooling.debug.dialogClose', 'Close')}
          onClick={onClose}
        >
          <X className="size-3.5" />
        </Button>
      </div>
      <div className="scrollbar-sleek flex min-h-0 flex-1 flex-col gap-3 overflow-auto p-4">
        <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
          <span className="rounded bg-accent px-1.5 py-0.5 font-mono text-[9px] text-foreground">
            {t('javaTooling.debug.fx', 'fx')}
          </span>
          <span className="truncate">
            {t('javaTooling.debug.evaluateFrame', 'Frame')}: {frameLabel ?? '—'}
          </span>
        </div>
        <ImeTextarea
          autoFocus
          value={expression}
          spellCheck={false}
          placeholder={t('javaTooling.debug.evaluatePlaceholder', 'Expression')}
          className="scrollbar-sleek h-24 w-full resize-none rounded-md border border-border bg-background/60 px-3 py-2 font-mono text-[12px] text-foreground outline-none placeholder:text-muted-foreground focus:border-theme-accent"
          onChange={(event) => setExpression(event.target.value)}
          onKeyDown={(event) => {
            if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
              event.preventDefault()
              void evaluate()
            }
          }}
        />
        <div className="min-h-[92px] rounded-md border border-border/70 bg-background/40 px-3 py-2">
          <div className="text-[9px] uppercase tracking-wide text-muted-foreground">
            {t('javaTooling.debug.evaluateResult', 'Result')}
          </div>
          {error ? (
            <div className="mt-1.5 whitespace-pre-wrap break-words font-mono text-[11px] text-destructive">
              {error}
            </div>
          ) : result ? (
            <div className="mt-1.5 flex items-start gap-2 font-mono text-[11px]">
              <span className="shrink-0 rounded bg-accent/60 px-1 py-0.5 text-[9px] text-muted-foreground">
                {result.typeName}
              </span>
              <span className="min-w-0 break-all text-foreground">{result.value}</span>
            </div>
          ) : (
            <div className="mt-1.5 text-[10px] text-muted-foreground">
              {t(
                'javaTooling.debug.evaluateHint',
                'Literals, locals, fields, method calls and primitive operators are supported.'
              )}
            </div>
          )}
          {history.length > 0 ? (
            <div className="mt-2 border-t border-border/50 pt-1.5">
              <div className="text-[8px] uppercase tracking-wide text-muted-foreground/70">
                {t('javaTooling.debug.evaluateRecent', 'Recent')}
              </div>
              {history.map((entry) => (
                <button
                  key={entry}
                  type="button"
                  className="flex h-5 w-full items-center rounded px-1 text-left font-mono text-[10px] text-muted-foreground hover:bg-accent hover:text-foreground"
                  onClick={() => setExpression(entry)}
                >
                  {entry}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <div className="text-[9px] text-muted-foreground">
          {t(
            'javaTooling.debug.evaluateShortcutHint',
            '⌘↩ to evaluate · values use the selected frame'
          )}
        </div>
      </div>
      <div className="flex h-12 shrink-0 items-center justify-end gap-2 border-t border-border px-4">
        <Button size="sm" variant="ghost" onClick={onClose}>
          {t('javaTooling.debug.cancel', 'Cancel')}
        </Button>
        <Button size="sm" disabled={busy || !expression.trim()} onClick={() => void evaluate()}>
          {busy ? <Loader2 className="animate-spin" /> : null}
          {t('javaTooling.debug.evaluateButton', 'Evaluate')}
        </Button>
      </div>
    </div>
  )
}

export function JavaEvaluateDialog({
  open,
  onOpenChange,
  frameLabel,
  onEvaluate
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  frameLabel: string | null
  onEvaluate: (expression: string) => Promise<{ value: string; typeName: string }>
}): React.JSX.Element | null {
  if (!open) {
    return null
  }
  return createPortal(
    <EvaluateDialogBody
      frameLabel={frameLabel}
      onEvaluate={onEvaluate}
      onClose={() => onOpenChange(false)}
    />,
    document.body
  )
}
