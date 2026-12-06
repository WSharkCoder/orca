import type { MavenProjectModel } from '../../../../../shared/java-tooling/maven/maven-project-model'
import type { JavaRunConfiguration } from '../../../../../shared/java-tooling/run/java-run-configuration'
import { IdeaIcon } from '@/components/icons/IdeaIcon'
import { useTranslate } from '@/i18n/use-translate'
import { JavaConfigField, javaConfigInputClass } from './JavaConfigField'

export function JavaTomcatSecondaryTabs({
  tab,
  draft,
  update,
  debugPort,
  onDebugPortChange,
  module
}: {
  tab: 'deployment' | 'startup'
  draft: JavaRunConfiguration
  update: <Key extends keyof JavaRunConfiguration>(
    key: Key,
    value: JavaRunConfiguration[Key]
  ) => void
  debugPort: string
  onDebugPortChange: (value: string) => void
  module: MavenProjectModel['modules'][number] | undefined
}): React.JSX.Element {
  const t = useTranslate()
  if (tab === 'deployment') {
    return (
      <div className="space-y-4">
        <div className="text-xs font-medium">
          {t('javaTooling.config.deployAtStartup', 'Deploy at the server startup')}
        </div>
        <div className="flex items-center gap-2 rounded-md border border-border bg-accent/50 px-3 py-2 text-[11px]">
          <IdeaIcon name="mavenProject" size={13} />
          <span className="min-w-0 flex-1 truncate">
            {module
              ? `${module.artifactId}:${module.packaging}`
              : t('javaTooling.config.artifact', 'WAR artifact')}
          </span>
          <span className="text-muted-foreground">{draft.contextPath}</span>
        </div>
        <div className="text-[11px] text-muted-foreground">
          {t('javaTooling.config.warBuild', 'Orca builds the WAR with Maven before launch.')}
        </div>
        <JavaConfigField label={t('javaTooling.config.warPath', 'WAR path')}>
          <div className="truncate rounded border border-border px-2 py-1 text-[11px] text-muted-foreground">
            {module?.warPath ?? t('javaTooling.config.warPending', 'Built on the next Run/Debug')}
          </div>
        </JavaConfigField>
        <JavaConfigField label={t('javaTooling.config.beforeLaunch', 'Before launch')}>
          <div className="text-[11px] text-muted-foreground">
            {t('javaTooling.config.buildWar', 'Build WAR')} ·{' '}
            {t('javaTooling.config.buildWarCommand', 'mvn -DskipTests package')}
          </div>
        </JavaConfigField>
      </div>
    )
  }
  return (
    <div className="space-y-3">
      <JavaConfigField label={t('javaTooling.config.startupPort', 'Debug port')}>
        <input
          className={javaConfigInputClass}
          inputMode="numeric"
          value={debugPort}
          onChange={(event) => onDebugPortChange(event.target.value)}
        />
      </JavaConfigField>
      <JavaConfigField label={t('javaTooling.config.jmxPort', 'JMX port')}>
        <input className={javaConfigInputClass} value="1099" readOnly disabled />
      </JavaConfigField>
      <JavaConfigField label={t('javaTooling.config.transport', 'Transport')}>
        <div className="text-[11px] text-muted-foreground">
          {t('javaTooling.config.transportValue', 'Socket · JDWP')}
        </div>
      </JavaConfigField>
      <JavaConfigField label={t('javaTooling.config.jre', 'JRE')}>
        <div className="text-[11px] text-muted-foreground">
          {draft.jdkHome || t('javaTooling.config.defaultJdk', 'Default (project JDK)')}
        </div>
      </JavaConfigField>
      <JavaConfigField label={t('javaTooling.tomcat.vmOptions', 'VM options')}>
        <input
          className={javaConfigInputClass}
          value={draft.vmOptions}
          placeholder={t('javaTooling.config.vmOptionsPlaceholder', '-Xmx512m')}
          onChange={(event) => update('vmOptions', event.target.value)}
        />
      </JavaConfigField>
      <JavaConfigField label={t('javaTooling.config.startupScript', 'Startup script')}>
        <div className="text-[11px] text-muted-foreground">
          {t('javaTooling.config.startupScriptValue', 'bin/startup.sh')}
        </div>
      </JavaConfigField>
      <JavaConfigField label={t('javaTooling.config.shutdownScript', 'Shutdown script')}>
        <div className="text-[11px] text-muted-foreground">
          {t('javaTooling.config.shutdownScriptValue', 'bin/shutdown.sh')}
        </div>
      </JavaConfigField>
    </div>
  )
}
