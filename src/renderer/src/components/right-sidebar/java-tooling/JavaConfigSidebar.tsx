import { Settings } from 'lucide-react'
import { IdeaIcon } from '@/components/icons/IdeaIcon'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'

export type JavaConfigSection = 'spring-boot' | 'tomcat' | 'maven'

export function JavaConfigSidebar({
  section,
  onSelect,
  springBootName
}: {
  section: JavaConfigSection
  onSelect: (section: JavaConfigSection) => void
  springBootName: string
}): React.JSX.Element {
  const t = useTranslate()
  const itemClass = (active: boolean): string =>
    cn(
      'ml-5 w-[calc(100%-1.25rem)] rounded px-2 py-1 text-left text-[11px]',
      active
        ? 'bg-accent text-foreground'
        : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground'
    )
  return (
    <aside className="w-[260px] shrink-0 border-r border-border bg-background/35 px-2 py-3">
      <div className="mb-2 flex items-center gap-2 px-2 text-muted-foreground">
        <Settings className="size-3.5" />
        <span className="text-[10px] uppercase tracking-wide">
          {t('javaTooling.config.list', 'Configurations')}
        </span>
      </div>
      <button
        type="button"
        className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs text-muted-foreground hover:bg-accent/50 hover:text-foreground"
        onClick={() => onSelect('spring-boot')}
      >
        <IdeaIcon name="springBoot" size={14} />
        <span>{t('javaTooling.config.springBoot', 'Spring Boot')}</span>
      </button>
      <button
        type="button"
        className={itemClass(section === 'spring-boot')}
        onClick={() => onSelect('spring-boot')}
      >
        {springBootName}
      </button>
      <button
        type="button"
        className="mt-2 flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs text-muted-foreground hover:bg-accent/50 hover:text-foreground"
        onClick={() => onSelect('tomcat')}
      >
        <IdeaIcon name="tomcat" size={14} />
        <span>{t('javaTooling.config.tomcatServer', 'Tomcat Server')}</span>
      </button>
      <button
        type="button"
        className={itemClass(section === 'tomcat')}
        onClick={() => onSelect('tomcat')}
      >
        {t('javaTooling.config.local', 'Local')}
      </button>
      <button
        type="button"
        className={cn(
          'mt-3 flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs',
          section === 'maven'
            ? 'bg-accent text-foreground'
            : 'text-muted-foreground hover:bg-accent/50 hover:text-foreground'
        )}
        onClick={() => onSelect('maven')}
      >
        <IdeaIcon name="mavenProject" size={14} />
        <span>{t('javaTooling.maven.label', 'Maven')}</span>
      </button>
    </aside>
  )
}
