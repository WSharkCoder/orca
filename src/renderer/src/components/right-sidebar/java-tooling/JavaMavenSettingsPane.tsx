import { Loader2 } from 'lucide-react'
import type { JavaMavenSettings } from '../../../../../shared/java-tooling/maven/maven-settings'
import { useTranslate } from '@/i18n/use-translate'
import { JavaMavenSettingsForm } from './JavaMavenSettingsForm'

export function JavaMavenSettingsPane({
  draft,
  update,
  pickingMavenHome,
  pickingRepository,
  onBrowseMavenHome,
  onBrowseRepository
}: {
  draft: JavaMavenSettings | null
  update: <Key extends keyof JavaMavenSettings>(key: Key, value: JavaMavenSettings[Key]) => void
  pickingMavenHome: boolean
  pickingRepository: boolean
  onBrowseMavenHome: () => void
  onBrowseRepository: () => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="scrollbar-sleek min-h-0 flex-1 overflow-auto px-5 py-4">
      {draft ? (
        <JavaMavenSettingsForm
          draft={draft}
          update={update}
          pickingMavenHome={pickingMavenHome}
          pickingRepository={pickingRepository}
          onBrowseMavenHome={onBrowseMavenHome}
          onBrowseRepository={onBrowseRepository}
        />
      ) : (
        <div className="flex h-48 items-center justify-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          {t('javaTooling.config.loading', 'Loading configuration…')}
        </div>
      )}
    </div>
  )
}
