import { useEffect, useRef, useState } from 'react'
import { ArrowDownToLine, Copy, Search, Trash2, WrapText, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'

function lineTone(line: string): string {
  if (/\b(ERROR|SEVERE|FATAL)\b|Exception|Error:/.test(line)) {
    return 'bg-destructive/10 text-destructive'
  }
  if (/\b(WARN|WARNING)\b|警告/.test(line)) {
    return 'bg-status-warning-background/60 text-status-warning'
  }
  return 'text-muted-foreground'
}

export function JavaDebugLogView({
  text,
  label,
  emptyMessage,
  hint,
  onCopy,
  onClear
}: {
  text: string
  label: string
  emptyMessage: string
  hint?: string
  onCopy: (text: string, label: string) => void
  onClear: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [wrap, setWrap] = useState(true)
  const [filterOpen, setFilterOpen] = useState(false)
  const [filter, setFilter] = useState('')
  const scrollRef = useRef<HTMLDivElement>(null)
  const lines = text.split(/\r?\n/)
  const visible = filter
    ? lines.filter((line) => line.toLowerCase().includes(filter.toLowerCase()))
    : lines

  useEffect(() => {
    const node = scrollRef.current
    if (node) {
      node.scrollTop = node.scrollHeight
    }
  }, [text, filter])

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-7 shrink-0 items-center gap-0.5 border-b border-border/60 px-1.5">
        {filterOpen ? (
          <div className="flex h-5 min-w-0 flex-1 items-center gap-1 rounded border border-border px-1.5">
            <Search className="size-2.5 shrink-0 text-muted-foreground" />
            <input
              autoFocus
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              placeholder={t('javaTooling.debug.filterLog', 'Filter log')}
              className="h-full min-w-0 flex-1 bg-transparent text-[10px] outline-none placeholder:text-muted-foreground"
            />
            <button
              type="button"
              aria-label={t('javaTooling.debug.closeFilter', 'Close filter')}
              onClick={() => {
                setFilterOpen(false)
                setFilter('')
              }}
            >
              <X className="size-3 text-muted-foreground" />
            </button>
          </div>
        ) : (
          <span className="text-[9px] text-muted-foreground/70">
            {hint ?? t('javaTooling.debug.logHint', 'Tomcat output · timestamps preserved')}
          </span>
        )}
        <span className="ml-auto flex items-center gap-0.5">
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={t('javaTooling.debug.scrollToEnd', 'Scroll to end')}
            title={t('javaTooling.debug.scrollToEnd', 'Scroll to end')}
            onClick={() => {
              const node = scrollRef.current
              if (node) {
                node.scrollTop = node.scrollHeight
              }
            }}
          >
            <ArrowDownToLine className="size-3" />
          </Button>
          <Button
            size="icon-xs"
            variant={wrap ? 'secondary' : 'ghost'}
            aria-label={t('javaTooling.debug.wrapLog', 'Wrap lines')}
            title={t('javaTooling.debug.wrapLog', 'Wrap lines')}
            onClick={() => setWrap((current) => !current)}
          >
            <WrapText className="size-3" />
          </Button>
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={t('javaTooling.debug.searchLog', 'Search log')}
            title={t('javaTooling.debug.searchLog', 'Search log')}
            onClick={() => setFilterOpen((current) => !current)}
          >
            <Search className="size-3" />
          </Button>
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={t('javaTooling.debug.copyLog', 'Copy log')}
            title={t('javaTooling.debug.copyLog', 'Copy log')}
            disabled={!text}
            onClick={() => onCopy(text, label)}
          >
            <Copy className="size-3" />
          </Button>
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={t('javaTooling.debug.clearLog', 'Clear log')}
            title={t('javaTooling.debug.clearLog', 'Clear log')}
            disabled={!text}
            onClick={onClear}
          >
            <Trash2 className="size-3" />
          </Button>
        </span>
      </div>
      <div
        ref={scrollRef}
        className={cn(
          'scrollbar-sleek min-h-0 flex-1 overflow-auto px-2 py-1.5 font-mono text-[10px] leading-[1.65]',
          wrap ? 'whitespace-pre-wrap break-words' : 'whitespace-pre'
        )}
      >
        {visible.some((line) => line.length > 0) ? (
          visible.map((line, index) => (
            <div key={`${index}:${line}`} className={cn('min-h-[1.2em] px-1', lineTone(line))}>
              {line}
            </div>
          ))
        ) : (
          <div className="px-1 py-1 text-[10px] text-muted-foreground">{emptyMessage}</div>
        )}
      </div>
      <div className="flex h-6 shrink-0 items-center gap-2 border-t border-border/60 px-2 text-[9px] text-muted-foreground">
        <span className="flex items-center gap-1">
          <span className="size-1.5 rounded-full bg-status-success" />
          {t('javaTooling.debug.streaming', 'Streaming')}
        </span>
        <span>{label}</span>
        <span>{t('javaTooling.debug.encoding', 'UTF-8')}</span>
        <span className="ml-auto">
          {t('javaTooling.debug.lineCount', '{{count}} lines', { count: lines.length })}
        </span>
      </div>
    </div>
  )
}
