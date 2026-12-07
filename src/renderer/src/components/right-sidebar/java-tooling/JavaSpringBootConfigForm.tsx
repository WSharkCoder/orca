import type { MavenProjectModel } from '../../../../../shared/java-tooling/maven/maven-project-model'
import type { JavaSpringBootConfiguration } from '../../../../../shared/java-tooling/run/java-run-configuration'
import type { JavaRuntimeCandidate } from '../../../../../shared/java-tooling/run/java-runtime-candidate'
import { useTranslate } from '@/i18n/use-translate'
import {
  JavaConfigEnvironmentEditor,
  type JavaConfigEnvironmentRow
} from './JavaConfigEnvironmentEditor'
import { JavaConfigField, javaConfigInputClass } from './JavaConfigField'
import { JavaRuntimePathField } from './JavaRuntimePathField'

export function JavaSpringBootConfigForm({
  draft,
  update,
  envRows,
  setEnvRows,
  httpPort,
  debugPort,
  onHttpPortChange,
  onDebugPortChange,
  pickingJdk,
  onBrowseJdk,
  module,
  jdkCandidates
}: {
  draft: JavaSpringBootConfiguration
  update: <Key extends keyof JavaSpringBootConfiguration>(
    key: Key,
    value: JavaSpringBootConfiguration[Key]
  ) => void
  envRows: JavaConfigEnvironmentRow[]
  setEnvRows: (rows: JavaConfigEnvironmentRow[]) => void
  httpPort: string
  debugPort: string
  onHttpPortChange: (value: string) => void
  onDebugPortChange: (value: string) => void
  pickingJdk: boolean
  onBrowseJdk: () => void
  module: MavenProjectModel['modules'][number] | undefined
  jdkCandidates: JavaRuntimeCandidate[]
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
      <JavaConfigField label={t('javaTooling.springBoot.module', 'Module')}>
        <div className="truncate rounded border border-border px-2 py-1 text-[11px] text-muted-foreground">
          {module?.artifactId ?? t('javaTooling.springBoot.moduleFallback', 'Maven module')}
        </div>
      </JavaConfigField>
      <JavaConfigField label={t('javaTooling.springBoot.mainClass', 'Main class')}>
        <input
          className={javaConfigInputClass}
          value={draft.mainClass}
          placeholder={t(
            'javaTooling.springBoot.mainClassPlaceholder',
            'Auto-detected by Spring Boot'
          )}
          onChange={(event) => update('mainClass', event.target.value)}
        />
      </JavaConfigField>
      <JavaConfigField label={t('javaTooling.config.jre', 'JRE')}>
        <JavaRuntimePathField
          value={draft.jdkHome}
          placeholder={t('javaTooling.config.jdkDefault', 'Default (project JDK)')}
          candidates={jdkCandidates}
          picking={pickingJdk}
          onBrowse={onBrowseJdk}
          onChange={(value) => update('jdkHome', value)}
        />
      </JavaConfigField>
      <div className="grid grid-cols-2 gap-3">
        <JavaConfigField label={t('javaTooling.springBoot.httpPort', 'Server port')}>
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
      </div>
      <JavaConfigField label={t('javaTooling.tomcat.vmOptions', 'VM options')}>
        <input
          className={javaConfigInputClass}
          value={draft.vmOptions}
          placeholder={t('javaTooling.config.vmOptionsPlaceholder', '-Xmx512m')}
          onChange={(event) => update('vmOptions', event.target.value)}
        />
      </JavaConfigField>
      <JavaConfigField label={t('javaTooling.springBoot.programArguments', 'Program arguments')}>
        <input
          className={javaConfigInputClass}
          value={draft.programArguments}
          onChange={(event) => update('programArguments', event.target.value)}
        />
      </JavaConfigField>
      <JavaConfigField label={t('javaTooling.springBoot.activeProfiles', 'Active profiles')}>
        <input
          className={javaConfigInputClass}
          value={draft.activeProfiles}
          placeholder={t('javaTooling.springBoot.profilesPlaceholder', 'dev,local')}
          onChange={(event) => update('activeProfiles', event.target.value)}
        />
      </JavaConfigField>
      <JavaConfigEnvironmentEditor rows={envRows} onChange={setEnvRows} />
      <JavaConfigField label={t('javaTooling.config.beforeLaunch', 'Before launch')}>
        <div className="text-[11px] text-muted-foreground">
          {t('javaTooling.springBoot.build', 'Build')} ·{' '}
          {t('javaTooling.springBoot.mavenCompile', 'Maven compile')}
        </div>
      </JavaConfigField>
      <div className="text-[10px] text-muted-foreground">
        {t(
          'javaTooling.springBoot.hint',
          'Saved with the workspace. Spring Boot launch uses the Maven module.'
        )}
      </div>
    </div>
  )
}
