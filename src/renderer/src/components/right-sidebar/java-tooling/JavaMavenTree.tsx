import { useState, type ReactNode } from 'react'
import { ChevronDown, ChevronRight, Folder, Loader2, Play } from 'lucide-react'
import { IdeaIcon } from '@/components/icons/IdeaIcon'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { useJavaTooling } from './java-tooling-context'
import { JavaMavenLibraries } from './JavaMavenLibraries'

const LIFECYCLE_GOALS = [
  'clean',
  'validate',
  'compile',
  'test',
  'package',
  'verify',
  'install',
  'site',
  'deploy'
] as const

function TreeRow({
  depth = 0,
  icon,
  label,
  suffix,
  selected = false,
  onClick
}: {
  depth?: number
  icon: ReactNode
  label: string
  suffix?: ReactNode
  selected?: boolean
  onClick?: () => void
}): React.JSX.Element {
  const className = cn(
    'flex h-[22px] w-full items-center gap-1.5 rounded-sm pr-2 text-left text-[11px]',
    selected ? 'bg-accent/70 text-foreground' : 'text-muted-foreground',
    onClick && 'hover:bg-accent/50 hover:text-foreground'
  )
  const style = { paddingLeft: 8 + depth * 12 }
  const body = (
    <>
      {icon}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {suffix}
    </>
  )
  return onClick ? (
    <button type="button" className={className} style={style} onClick={onClick}>
      {body}
    </button>
  ) : (
    <div className={className} style={style}>
      {body}
    </div>
  )
}

export function JavaMavenTree(): React.JSX.Element {
  const t = useTranslate()
  const panel = useJavaTooling()
  const model = panel.model
  const module = model?.modules[0]
  const [expanded, setExpanded] = useState({
    module: true,
    lifecycle: true,
    profiles: false,
    plugins: false,
    repositories: false
  })

  const toggle = (key: keyof typeof expanded): void => {
    setExpanded((current) => ({ ...current, [key]: !current[key] }))
  }

  return (
    <div className="scrollbar-sleek min-h-0 flex-1 overflow-auto py-1">
      <TreeRow
        icon={
          expanded.profiles ? (
            <ChevronDown className="size-3 shrink-0" />
          ) : (
            <ChevronRight className="size-3 shrink-0" />
          )
        }
        label={t('javaTooling.maven.profiles', 'Profiles')}
        suffix={<span className="text-[10px] text-muted-foreground/70">0</span>}
        onClick={() => toggle('profiles')}
      />
      {expanded.profiles ? (
        <div className="px-6 py-1 text-[10px] text-muted-foreground/70">
          {t('javaTooling.maven.noProfiles', 'No active profiles')}
        </div>
      ) : null}
      <TreeRow
        icon={
          <>
            {expanded.module ? (
              <ChevronDown className="size-3 shrink-0" />
            ) : (
              <ChevronRight className="size-3 shrink-0" />
            )}
            <IdeaIcon name="mavenProject" size={12} />
          </>
        }
        label={module?.artifactId ?? t('javaTooling.maven.module', 'Maven module')}
        suffix={
          module?.packaging ? (
            <span className="text-[9px] text-muted-foreground/70">{module.packaging}</span>
          ) : undefined
        }
        onClick={() => toggle('module')}
      />
      {expanded.module ? (
        <>
          <TreeRow
            depth={1}
            icon={
              <>
                {expanded.lifecycle ? (
                  <ChevronDown className="size-3 shrink-0" />
                ) : (
                  <ChevronRight className="size-3 shrink-0" />
                )}
                <Folder className="size-3 shrink-0" />
              </>
            }
            label={t('javaTooling.maven.lifecycle', 'Lifecycle')}
            onClick={() => toggle('lifecycle')}
          />
          {expanded.lifecycle
            ? LIFECYCLE_GOALS.map((goal) => {
                const active = panel.mavenGoal === goal
                return (
                  <button
                    key={goal}
                    type="button"
                    className="group flex h-[20px] w-full items-center gap-1.5 pr-2 text-left text-[10.5px] text-muted-foreground/80 hover:bg-accent/50 hover:text-foreground disabled:pointer-events-none disabled:opacity-60"
                    style={{ paddingLeft: 32 }}
                    disabled={panel.mavenGoal !== null || panel.busy}
                    onClick={() => void panel.runMavenGoal(goal)}
                    title={t('javaTooling.maven.runGoal', 'Run mvn {{goal}}', { goal })}
                  >
                    {active ? (
                      <Loader2 className="size-3 shrink-0 animate-spin" />
                    ) : (
                      <span className="size-1 rounded-full bg-muted-foreground/35" />
                    )}
                    <span className="flex-1 truncate">{goal}</span>
                    <Play className="size-2.5 shrink-0 opacity-0 group-hover:opacity-70" />
                  </button>
                )
              })
            : null}
          <TreeRow
            depth={1}
            icon={
              expanded.plugins ? (
                <ChevronDown className="size-3 shrink-0" />
              ) : (
                <ChevronRight className="size-3 shrink-0" />
              )
            }
            label={t('javaTooling.maven.plugins', 'Plugins')}
            onClick={() => toggle('plugins')}
          />
          {expanded.plugins ? (
            <div className="px-6 py-1 text-[10px] text-muted-foreground/70">
              {t('javaTooling.maven.noPlugins', 'No plugin data indexed')}
            </div>
          ) : null}
          <JavaMavenLibraries />
          <TreeRow
            depth={1}
            icon={
              expanded.repositories ? (
                <ChevronDown className="size-3 shrink-0" />
              ) : (
                <ChevronRight className="size-3 shrink-0" />
              )
            }
            label={t('javaTooling.maven.repositories', 'Maven Repositories')}
            onClick={() => toggle('repositories')}
          />
          {expanded.repositories ? (
            <div className="px-6 py-1 text-[10px] text-muted-foreground/70">
              {t(
                'javaTooling.maven.noRepositories',
                'Local ~/.m2/repository and remote Maven repositories'
              )}
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  )
}
