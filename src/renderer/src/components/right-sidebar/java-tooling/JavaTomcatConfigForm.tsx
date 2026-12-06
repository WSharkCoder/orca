import { FolderOpen, Loader2 } from 'lucide-react'
import type { MavenProjectModel } from '../../../../../shared/java-tooling/maven/maven-project-model'
import type { JavaRunConfiguration } from '../../../../../shared/java-tooling/run/java-run-configuration'
import { IdeaIcon } from '@/components/icons/IdeaIcon'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import {
  JavaConfigEnvironmentEditor,
  type JavaConfigEnvironmentRow
} from './JavaConfigEnvironmentEditor'
import { JavaConfigField, javaConfigInputClass } from './JavaConfigField'

export function JavaTomcatConfigForm({
  draft,
  update,
  envRows,
  setEnvRows,
  httpPort,
  debugPort,
  onHttpPortChange,
  onDebugPortChange,
  pickingTomcat,
  pickingJdk,
  onBrowseTomcat,
  onBrowseJdk,
  module
}: {
  draft: JavaRunConfiguration
  update: <Key extends keyof JavaRunConfiguration>(
    key: Key,
    value: JavaRunConfiguration[Key]
  ) => void
  envRows: JavaConfigEnvironmentRow[]
  setEnvRows: (rows: JavaConfigEnvironmentRow[]) => void
  httpPort: string
  debugPort: string
  onHttpPortChange: (value: string) => void
  onDebugPortChange: (value: string) => void
  pickingTomcat: boolean
  pickingJdk: boolean
  onBrowseTomcat: () => void
  onBrowseJdk: () => void
  module: MavenProjectModel['modules'][number] | undefined
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="space-y-3">
      <JavaConfigField label={t('javaTooling.config.name', 'Name')}>
        <input
          className={javaConfigInputClass}
          value={draft.name}
          onChange={(event) => update('name', event.target.value)}
        />
      </JavaConfigField>
      <JavaConfigField label={t('javaTooling.tomcat.home', 'Tomcat home')}>
        <div className="flex min-w-0 items-center gap-2">
          <input
            className={javaConfigInputClass}
            value={draft.tomcatHome}
            placeholder={t('javaTooling.tomcat.homePlaceholder', 'CATALINA_HOME or install path')}
            onChange={(event) => update('tomcatHome', event.target.value)}
          />
          <Button
            size="toolbar"
            variant="outline"
            onClick={onBrowseTomcat}
            disabled={pickingTomcat}
          >
            {pickingTomcat ? (
              <Loader2 className="animate-spin" />
            ) : (
              <FolderOpen className="size-3.5" />
            )}
            {t('javaTooling.config.browse', 'Browse')}
          </Button>
        </div>
      </JavaConfigField>
      <JavaConfigField label={t('javaTooling.config.jre', 'JRE')}>
        <div className="flex min-w-0 items-center gap-2">
          <input
            className={javaConfigInputClass}
            value={draft.jdkHome ?? ''}
            placeholder={t('javaTooling.config.jdkDefault', 'Default (project JDK)')}
            onChange={(event) => update('jdkHome', event.target.value)}
          />
          <Button size="toolbar" variant="outline" onClick={onBrowseJdk} disabled={pickingJdk}>
            {pickingJdk ? (
              <Loader2 className="animate-spin" />
            ) : (
              <FolderOpen className="size-3.5" />
            )}
            {t('javaTooling.config.browse', 'Browse')}
          </Button>
          <span className="shrink-0 text-[9px] text-muted-foreground">
            {t('javaTooling.config.tomcatVersion', 'Apache Tomcat 10.1+')}
          </span>
        </div>
      </JavaConfigField>
      <div className="grid grid-cols-2 gap-3">
        <JavaConfigField label={t('javaTooling.tomcat.contextPath', 'Context path')}>
          <input
            className={javaConfigInputClass}
            value={draft.contextPath}
            onChange={(event) => update('contextPath', event.target.value)}
          />
        </JavaConfigField>
        <JavaConfigField label={t('javaTooling.tomcat.httpPort', 'HTTP port')}>
          <input
            className={javaConfigInputClass}
            inputMode="numeric"
            value={httpPort}
            onChange={(event) => onHttpPortChange(event.target.value)}
          />
        </JavaConfigField>
        <JavaConfigField label={t('javaTooling.tomcat.debugPort', 'Debug port')}>
          <input
            className={javaConfigInputClass}
            inputMode="numeric"
            value={debugPort}
            onChange={(event) => onDebugPortChange(event.target.value)}
          />
        </JavaConfigField>
        <JavaConfigField label={t('javaTooling.config.ajpPort', 'AJP port')}>
          <input className={javaConfigInputClass} value="8009" readOnly disabled />
        </JavaConfigField>
      </div>
      <JavaConfigField label={t('javaTooling.tomcat.vmOptions', 'VM options')}>
        <input
          className={javaConfigInputClass}
          value={draft.vmOptions}
          placeholder={t('javaTooling.config.vmOptionsPlaceholder', '-Xmx512m')}
          onChange={(event) => update('vmOptions', event.target.value)}
        />
      </JavaConfigField>
      <JavaConfigEnvironmentEditor rows={envRows} onChange={setEnvRows} />
      <JavaConfigField label={t('javaTooling.config.modulePom', 'Module POM')}>
        <div className="truncate rounded border border-border px-2 py-1 text-[11px] text-muted-foreground">
          {draft.modulePomPath ||
            module?.pomPath ||
            t('javaTooling.config.modulePomFallback', 'pom.xml')}
        </div>
      </JavaConfigField>
      <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
        <IdeaIcon name="tomcat" size={12} />
        {t(
          'javaTooling.config.ajpHint',
          'AJP and JMX use Tomcat defaults; Orca configures HTTP and JDWP.'
        )}
      </div>
    </div>
  )
}
