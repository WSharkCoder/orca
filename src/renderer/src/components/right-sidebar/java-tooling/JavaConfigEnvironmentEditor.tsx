import { Plus, Trash2 } from 'lucide-react'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'

export type JavaConfigEnvironmentRow = { id: string; key: string; value: string }

const inputClass =
  'h-7 w-full rounded-md border border-input bg-transparent px-2 text-xs outline-none placeholder:text-muted-foreground focus-visible:ring-1 focus-visible:ring-ring'

export function JavaConfigEnvironmentEditor({
  rows,
  onChange
}: {
  rows: JavaConfigEnvironmentRow[]
  onChange: (rows: JavaConfigEnvironmentRow[]) => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="space-y-1.5 rounded-md border border-border/70 p-2.5">
      <div className="flex items-center gap-2">
        <span className="text-[11px] font-medium">
          {t('javaTooling.config.environment', 'Environment variables')}
        </span>
        <span className="text-[10px] text-muted-foreground">
          {t('javaTooling.config.environmentHint', 'Inherits parent environment')}
        </span>
        <Button
          size="xs"
          variant="ghost"
          className="ml-auto"
          onClick={() =>
            onChange([...rows, { id: createNonSecureContextUuid(), key: '', value: '' }])
          }
        >
          <Plus />
          {t('javaTooling.config.addVariable', 'Add')}
        </Button>
      </div>
      {rows.length === 0 ? (
        <div className="py-1 text-[10px] text-muted-foreground">
          {t('javaTooling.config.noVariables', 'No custom environment variables.')}
        </div>
      ) : (
        rows.map((row, index) => (
          <div
            key={row.id}
            className="grid grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)_auto] items-center gap-2"
          >
            <input
              className={inputClass}
              value={row.key}
              placeholder={t('javaTooling.config.variableName', 'NAME')}
              onChange={(event) =>
                onChange(
                  rows.map((entry, entryIndex) =>
                    entryIndex === index ? { ...entry, key: event.target.value } : entry
                  )
                )
              }
            />
            <input
              className={inputClass}
              value={row.value}
              placeholder={t('javaTooling.config.variableValue', 'value')}
              onChange={(event) =>
                onChange(
                  rows.map((entry, entryIndex) =>
                    entryIndex === index ? { ...entry, value: event.target.value } : entry
                  )
                )
              }
            />
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label={t('javaTooling.config.removeVariable', 'Remove variable')}
              onClick={() => onChange(rows.filter((_, entryIndex) => entryIndex !== index))}
            >
              <Trash2 />
            </Button>
          </div>
        ))
      )}
    </div>
  )
}
