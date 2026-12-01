import { Bug, Play, Save, Square } from 'lucide-react'
import type { JavaRunConfiguration } from '../../../../../shared/java-tooling/run/java-run-configuration'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'

type JavaTomcatFormProps = {
  config: JavaRunConfiguration
  disabled: boolean
  running: boolean
  onChange: (config: JavaRunConfiguration) => void
  onSave: () => void
  onRun: () => void
  onDebug: () => void
  onStop: () => void
}

const fieldClass =
  'h-7 w-full rounded-md border border-input bg-transparent px-2 text-xs outline-none placeholder:text-muted-foreground focus-visible:ring-1 focus-visible:ring-ring'

export function JavaTomcatForm({
  config,
  disabled,
  running,
  onChange,
  onSave,
  onRun,
  onDebug,
  onStop
}: JavaTomcatFormProps): React.JSX.Element {
  const t = useTranslate()
  const update = <Key extends keyof JavaRunConfiguration>(
    key: Key,
    value: JavaRunConfiguration[Key]
  ): void => onChange({ ...config, [key]: value })

  return (
    <div className="space-y-2 px-3 py-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-foreground">
          {t('javaTooling.tomcat.title', 'Tomcat')}
        </span>
        <div className="flex items-center gap-1">
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={t('javaTooling.tomcat.save', 'Save configuration')}
            onClick={onSave}
            disabled={disabled}
          >
            <Save />
          </Button>
          {running ? (
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label={t('javaTooling.tomcat.stop', 'Stop Tomcat')}
              onClick={onStop}
            >
              <Square />
            </Button>
          ) : (
            <>
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label={t('javaTooling.tomcat.run', 'Run on Tomcat')}
                onClick={onRun}
                disabled={disabled}
              >
                <Play />
              </Button>
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label={t('javaTooling.tomcat.debug', 'Debug on Tomcat')}
                onClick={onDebug}
                disabled={disabled}
              >
                <Bug />
              </Button>
            </>
          )}
        </div>
      </div>
      <label className="block space-y-1">
        <span className="text-[11px] text-muted-foreground">
          {t('javaTooling.tomcat.home', 'Tomcat home')}
        </span>
        <input
          className={fieldClass}
          value={config.tomcatHome}
          placeholder={t('javaTooling.tomcat.homePlaceholder', 'CATALINA_HOME or install path')}
          onChange={(event) => update('tomcatHome', event.target.value)}
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block space-y-1">
          <span className="text-[11px] text-muted-foreground">
            {t('javaTooling.tomcat.contextPath', 'Context path')}
          </span>
          <input
            className={fieldClass}
            value={config.contextPath}
            onChange={(event) => update('contextPath', event.target.value)}
          />
        </label>
        <label className="block space-y-1">
          <span className="text-[11px] text-muted-foreground">
            {t('javaTooling.tomcat.httpPort', 'HTTP port')}
          </span>
          <input
            className={fieldClass}
            type="number"
            value={config.httpPort}
            onChange={(event) => update('httpPort', Number(event.target.value))}
          />
        </label>
        <label className="block space-y-1">
          <span className="text-[11px] text-muted-foreground">
            {t('javaTooling.tomcat.debugPort', 'Debug port')}
          </span>
          <input
            className={fieldClass}
            type="number"
            value={config.debugPort}
            onChange={(event) => update('debugPort', Number(event.target.value))}
          />
        </label>
        <label className="block space-y-1">
          <span className="text-[11px] text-muted-foreground">
            {t('javaTooling.tomcat.vmOptions', 'VM options')}
          </span>
          <input
            className={fieldClass}
            value={config.vmOptions}
            onChange={(event) => update('vmOptions', event.target.value)}
          />
        </label>
      </div>
    </div>
  )
}
