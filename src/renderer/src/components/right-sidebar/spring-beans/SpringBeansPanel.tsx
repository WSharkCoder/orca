import { useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronRight, Loader2, Sprout } from 'lucide-react'
import type { SpringBean } from '../../../../../shared/code-intelligence/spring/spring-bean'
import type { SpringInjectionPoint } from '../../../../../shared/code-intelligence/spring/spring-injection-point'
import type { IndexStatus } from '../../../../../shared/code-intelligence/index-status'
import { useAppStore } from '@/store'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { openCodeLocation } from '../../editor/code-intelligence/navigation/open-code-location'
import { toast } from 'sonner'

function fileName(filePath: string): string {
  return filePath.split(/[\\/]/).at(-1) ?? filePath
}

function statusLabel(
  t: ReturnType<typeof useTranslate>,
  status: IndexStatus | undefined
): string | null {
  if (!status || status.phase === 'idle') {
    return t('codeIntelligence.springPanel.notIndexed', 'Spring index has not started.')
  }
  if (status.phase === 'indexing' || status.phase === 'scanning') {
    return t('codeIntelligence.springPanel.indexing', 'Indexing {{done}}/{{total}}', {
      done: status.indexedFiles,
      total: status.totalFiles
    })
  }
  if (status.phase === 'error') {
    return status.message ?? t('codeIntelligence.springPanel.error', 'Spring index failed.')
  }
  if (status.phase === 'unsupported') {
    return t('codeIntelligence.springPanel.unsupported', 'Spring index is unavailable.')
  }
  return null
}

export function SpringBeansPanel(): React.JSX.Element {
  const t = useTranslate()
  const activeWorktreeId = useAppStore((state) => state.activeWorktreeId)
  const worktree = useAppStore((state) =>
    activeWorktreeId ? state.getKnownWorktreeById(activeWorktreeId) : null
  )
  const status = useAppStore((state) =>
    activeWorktreeId ? state.codeIntelligenceStatusByWorktree[activeWorktreeId] : undefined
  )
  const [query, setQuery] = useState('')
  const [beans, setBeans] = useState<SpringBean[]>([])
  const [loading, setLoading] = useState(false)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [pointsByBean, setPointsByBean] = useState<Record<string, SpringInjectionPoint[]>>({})
  const rootPath = worktree?.path ?? ''

  useEffect(() => {
    if (!activeWorktreeId || !rootPath) {
      return
    }
    void window.api.codeIntelligence.ensure({ worktreeId: activeWorktreeId, rootPath })
  }, [activeWorktreeId, rootPath])

  useEffect(() => {
    if (!activeWorktreeId || !rootPath) {
      setBeans([])
      return
    }
    if (status?.phase !== 'ready' && status?.phase !== 'partial') {
      return
    }
    let cancelled = false
    setLoading(true)
    void window.api.codeIntelligence
      .springBeans({ worktreeId: activeWorktreeId, rootPath, limit: 500 })
      .then((result) => {
        if (!cancelled && result.type === 'springBeans') {
          setBeans(result.result.beans)
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          toast.error(error instanceof Error ? error.message : String(error))
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [activeWorktreeId, rootPath, status?.phase, status?.revision])

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    if (!normalized) {
      return beans
    }
    return beans.filter(
      (bean) =>
        bean.name.toLowerCase().includes(normalized) ||
        bean.typeText.toLowerCase().includes(normalized) ||
        bean.annotations.some((annotation) => annotation.toLowerCase().includes(normalized))
    )
  }, [beans, query])

  const toggleBean = (bean: SpringBean): void => {
    if (!activeWorktreeId || !rootPath) {
      return
    }
    setExpanded((current) => {
      const next = new Set(current)
      if (next.has(bean.key)) {
        next.delete(bean.key)
        return next
      }
      next.add(bean.key)
      return next
    })
    if (pointsByBean[bean.key]) {
      return
    }
    void window.api.codeIntelligence
      .springInjectionPoints({
        worktreeId: activeWorktreeId,
        rootPath,
        beanKey: bean.key,
        limit: 100
      })
      .then((result) => {
        if (result.type === 'springInjectionPoints') {
          setPointsByBean((current) => ({
            ...current,
            [bean.key]: result.result.injectionPoints
          }))
        }
      })
  }

  const message = statusLabel(t, status)
  const workspace =
    activeWorktreeId && rootPath ? { worktreeId: activeWorktreeId, rootPath } : undefined

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b border-border/60 px-3 py-2">
        <Sprout className="size-4 text-muted-foreground" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t('codeIntelligence.springPanel.search', 'Search beans...')}
          className="h-7 min-w-0 flex-1 rounded-md border border-input bg-transparent px-2 text-xs outline-none placeholder:text-muted-foreground focus-visible:ring-1 focus-visible:ring-ring"
        />
        {loading ? <Loader2 className="size-4 animate-spin text-muted-foreground" /> : null}
      </div>
      {message ? (
        <div className="flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground">
          {status?.phase === 'indexing' || status?.phase === 'scanning' ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : null}
          <span>{message}</span>
        </div>
      ) : null}
      <div className="scrollbar-sleek min-h-0 flex-1 overflow-auto px-1 py-1">
        {filtered.length === 0 && !loading ? (
          <div className="px-2 py-6 text-center text-xs text-muted-foreground">
            {status?.phase === 'ready' || status?.phase === 'partial'
              ? t('codeIntelligence.springPanel.empty', 'No Spring beans found.')
              : t(
                  'codeIntelligence.springPanel.hint',
                  'Open a Java or Groovy workspace to index Spring beans.'
                )}
          </div>
        ) : null}
        {filtered.map((bean) => {
          const isExpanded = expanded.has(bean.key)
          const points = pointsByBean[bean.key] ?? []
          return (
            <div key={bean.key}>
              <div
                className={cn(
                  'group flex items-center gap-1 rounded-md px-1.5 py-1 text-xs hover:bg-accent'
                )}
              >
                <button
                  type="button"
                  aria-label={
                    isExpanded
                      ? t('codeIntelligence.springPanel.collapse', 'Collapse')
                      : t('codeIntelligence.springPanel.expand', 'Expand')
                  }
                  className="flex size-4 shrink-0 items-center justify-center text-muted-foreground"
                  onClick={() => toggleBean(bean)}
                >
                  {isExpanded ? (
                    <ChevronDown className="size-3.5" />
                  ) : (
                    <ChevronRight className="size-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  className="flex min-w-0 flex-1 flex-col items-start text-left"
                  onClick={() =>
                    openCodeLocation(
                      { filePath: bean.filePath, range: bean.nameRange, kind: 'class' },
                      workspace
                    )
                  }
                >
                  <span className="flex w-full items-center gap-2">
                    <span className="truncate font-medium">{bean.name}</span>
                    <span className="truncate text-2xs text-muted-foreground">{bean.typeText}</span>
                  </span>
                  <span className="flex w-full items-center gap-2 text-2xs text-muted-foreground">
                    <span className="truncate">{bean.kind}</span>
                    <span className="truncate">
                      {fileName(bean.filePath)}:{bean.range.startLine}
                    </span>
                    {bean.injectionCount > 0 ? (
                      <span className="shrink-0">
                        {t('codeIntelligence.springPanel.usageCount', '{{count}} uses', {
                          count: bean.injectionCount
                        })}
                      </span>
                    ) : null}
                  </span>
                </button>
              </div>
              {isExpanded ? (
                <div className="ml-5 border-l border-border/60 pl-2">
                  {points.length === 0 ? (
                    <div className="px-2 py-1 text-2xs text-muted-foreground">
                      {t(
                        'codeIntelligence.springPanel.noInjectionPoints',
                        'No injected dependencies.'
                      )}
                    </div>
                  ) : (
                    points.map((point) => (
                      <button
                        key={point.key}
                        type="button"
                        className="flex w-full items-center gap-2 rounded px-2 py-1 text-left text-2xs hover:bg-accent"
                        onClick={() =>
                          openCodeLocation(
                            { filePath: point.filePath, range: point.nameRange, kind: 'field' },
                            workspace
                          )
                        }
                      >
                        <span className="truncate">{point.name}</span>
                        <span className="truncate text-muted-foreground">{point.beanTypeText}</span>
                      </button>
                    ))
                  )}
                </div>
              ) : null}
            </div>
          )
        })}
      </div>
    </div>
  )
}
