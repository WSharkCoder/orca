import { FolderOpen, Loader2 } from 'lucide-react'
import type { JavaMavenSettings } from '../../../../../shared/java-tooling/maven/maven-settings'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { JavaConfigField, javaConfigInputClass } from './JavaConfigField'

export function JavaMavenSettingsForm({
  draft,
  update,
  pickingMavenHome,
  pickingRepository,
  onBrowseMavenHome,
  onBrowseRepository
}: {
  draft: JavaMavenSettings
  update: <Key extends keyof JavaMavenSettings>(key: Key, value: JavaMavenSettings[Key]) => void
  pickingMavenHome: boolean
  pickingRepository: boolean
  onBrowseMavenHome: () => void
  onBrowseRepository: () => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="space-y-3">
      <div>
        <div className="text-xs font-medium">{t('javaTooling.maven.settingsTitle', 'Maven')}</div>
        <div className="mt-1 text-[10px] text-muted-foreground">
          {t(
            'javaTooling.maven.settingsHint',
            'Used by Maven sync, dependency sources and run configurations.'
          )}
        </div>
      </div>
      <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
        <input
          type="checkbox"
          className="size-3 accent-[var(--theme-accent)]"
          checked={draft.offline}
          onChange={(event) => update('offline', event.target.checked)}
        />
        {t('javaTooling.maven.offline', 'Work offline')}
      </label>
      <JavaConfigField label={t('javaTooling.maven.homePath', 'Maven home path')}>
        <div className="flex min-w-0 items-center gap-2">
          <input
            className={javaConfigInputClass}
            value={draft.mavenHome}
            placeholder={t('javaTooling.maven.homePlaceholder', 'mvnw or system Maven')}
            onChange={(event) => update('mavenHome', event.target.value)}
          />
          <Button
            size="toolbar"
            variant="outline"
            onClick={onBrowseMavenHome}
            disabled={pickingMavenHome}
          >
            {pickingMavenHome ? (
              <Loader2 className="animate-spin" />
            ) : (
              <FolderOpen className="size-3.5" />
            )}
            {t('javaTooling.config.browse', 'Browse')}
          </Button>
        </div>
      </JavaConfigField>
      <JavaConfigField label={t('javaTooling.maven.userSettings', 'User settings file')}>
        <input
          className={javaConfigInputClass}
          value={draft.userSettingsPath}
          placeholder={t('javaTooling.maven.userSettingsPlaceholder', '~/.m2/settings.xml')}
          onChange={(event) => update('userSettingsPath', event.target.value)}
        />
      </JavaConfigField>
      <JavaConfigField label={t('javaTooling.maven.localRepository', 'Local repository')}>
        <div className="flex min-w-0 items-center gap-2">
          <input
            className={javaConfigInputClass}
            value={draft.localRepository}
            placeholder={t(
              'javaTooling.maven.localRepositoryPlaceholder',
              'Maven default (~/.m2/repository)'
            )}
            onChange={(event) => update('localRepository', event.target.value)}
          />
          <Button
            size="toolbar"
            variant="outline"
            onClick={onBrowseRepository}
            disabled={pickingRepository}
          >
            {pickingRepository ? (
              <Loader2 className="animate-spin" />
            ) : (
              <FolderOpen className="size-3.5" />
            )}
            {t('javaTooling.config.browse', 'Browse')}
          </Button>
        </div>
      </JavaConfigField>
      <div className="rounded-md border border-border/60 bg-background/30 px-2.5 py-2 text-[10px] leading-relaxed text-muted-foreground">
        {t(
          'javaTooling.maven.settingsNote',
          'Empty paths use the project Maven wrapper or system Maven and the default local repository. Saving settings invalidates the current Maven model and triggers a new sync.'
        )}
      </div>
    </div>
  )
}
