import { useState } from 'react'
import { ChevronDown, ChevronRight, FileCode2, Library, Package, Search } from 'lucide-react'
import type {
  MavenDependencyModel,
  MavenProjectModel
} from '../../../../../shared/java-tooling/maven/maven-project-model'
import { openCodeLocation } from '../../editor/code-intelligence/navigation/open-code-location'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { useJavaTooling } from './java-tooling-context'

const SOURCE_PAGE_SIZE = 40

function jarName(classpathEntry: string): string {
  return (classpathEntry.split(/[/\\]/).at(-1) ?? classpathEntry).replace(/\.jar$/i, '')
}

function dependenciesOf(model: MavenProjectModel | undefined): MavenDependencyModel[] {
  if (model?.dependencies) {
    return model.dependencies
  }
  return (model?.classpath ?? []).map((jarPath) => ({
    jarPath,
    name: jarName(jarPath),
    groupId: '',
    artifactId: jarName(jarPath),
    version: '',
    sourceJarPath: null,
    sourceFiles: []
  }))
}

/** Drops the cache hash segment: <hash>/org/springframework/... */
function sourceLabel(filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/')
  const marker = '/dependency-sources/'
  const markerIndex = normalized.indexOf(marker)
  const relative = markerIndex !== -1 ? normalized.slice(markerIndex + marker.length) : normalized
  const parts = relative.split('/').filter(Boolean)
  return parts.length > 1 ? parts.slice(1).join('/') : (parts.at(-1) ?? filePath)
}

function libraryLabel(dependency: MavenDependencyModel): string {
  return dependency.groupId
    ? `Maven: ${dependency.groupId}:${dependency.artifactId}:${dependency.version}`
    : dependency.name
}

function jdkVersion(jdkHome: string | undefined): string {
  if (!jdkHome) {
    return 'JDK'
  }
  return /(?:java|jdk)[/-](\d+)/i.exec(jdkHome)?.[1] ?? 'JDK'
}

export function JavaMavenLibraries(): React.JSX.Element {
  const t = useTranslate()
  const panel = useJavaTooling()
  const dependencies = dependenciesOf(panel.model)
  const [expanded, setExpanded] = useState(true)
  const [filter, setFilter] = useState('')
  const [expandedJar, setExpandedJar] = useState<string | null>(null)
  const [sourcesOpen, setSourcesOpen] = useState<string | null>(null)
  const [sourceLimits, setSourceLimits] = useState<Record<string, number>>({})
  const query = filter.trim().toLowerCase()
  const filtered = dependencies
    .filter((dependency) => (query ? libraryLabel(dependency).toLowerCase().includes(query) : true))
    .sort(
      (left, right) =>
        left.groupId.localeCompare(right.groupId) ||
        left.artifactId.localeCompare(right.artifactId) ||
        left.version.localeCompare(right.version)
    )
  const jdkHome = panel.config?.jdkHome?.trim() || ''
  const jdk = jdkVersion(jdkHome)

  const openSource = (filePath: string): void => {
    openCodeLocation({
      filePath,
      range: { startLine: 1, startColumn: 1, endLine: 1, endColumn: 1 }
    })
  }

  return (
    <div>
      <button
        type="button"
        className="flex h-[22px] w-full items-center gap-1.5 rounded-sm pr-2 text-left text-[11px] text-muted-foreground hover:bg-accent/50 hover:text-foreground"
        style={{ paddingLeft: 20 }}
        onClick={() => setExpanded((current) => !current)}
      >
        {expanded ? (
          <ChevronDown className="size-3 shrink-0" />
        ) : (
          <ChevronRight className="size-3 shrink-0" />
        )}
        <Library className="size-3 shrink-0" />
        <span className="min-w-0 flex-1 truncate">
          {t('javaTooling.maven.externalLibraries', 'External Libraries')}
        </span>
        <span className="shrink-0 text-[10px] text-muted-foreground/70">
          {dependencies.length + 1}
        </span>
      </button>
      {expanded ? (
        <>
          <div className="mx-2 mb-1 flex h-6 items-center gap-1.5 rounded border border-border/60 bg-background/30 px-1.5">
            <Search className="size-2.5 shrink-0 text-muted-foreground" />
            <input
              className="h-full min-w-0 flex-1 bg-transparent text-[10px] outline-none placeholder:text-muted-foreground/60"
              value={filter}
              placeholder={t(
                'javaTooling.maven.filterLibraries',
                'Filter by group, artifact or class'
              )}
              onChange={(event) => setFilter(event.target.value)}
            />
          </div>
          <div
            className="flex h-[21px] items-center gap-1.5 pr-2 text-[10px] text-muted-foreground"
            style={{ paddingLeft: 32 }}
            title={jdkHome || t('javaTooling.config.jdkDefault', 'Default (project JDK)')}
          >
            <Library className="size-2.5 shrink-0 text-muted-foreground/60" />
            <span className="shrink-0 font-mono text-[9px] text-foreground/80">{`< ${jdk} >`}</span>
            <span className="min-w-0 flex-1 truncate text-[9px] text-muted-foreground/60">
              {jdkHome || t('javaTooling.config.jdkDefault', 'Default (project JDK)')}
            </span>
          </div>
          {filtered.length === 0 ? (
            <div className="px-6 py-1 text-[10px] text-muted-foreground/70">
              {dependencies.length === 0
                ? panel.busy
                  ? t('javaTooling.maven.resolving', 'Resolving dependencies…')
                  : t('javaTooling.maven.emptyDependencies', 'Sync to load dependencies')
                : t('javaTooling.maven.noLibraryMatch', 'No matching libraries')}
            </div>
          ) : (
            filtered.map((dependency) => {
              const hasSources = dependency.sourceFiles.length > 0
              const isOpen = expandedJar === dependency.jarPath
              const isSourcesOpen = sourcesOpen === dependency.jarPath
              const limit = sourceLimits[dependency.jarPath] ?? SOURCE_PAGE_SIZE
              const visibleSources = dependency.sourceFiles.slice(0, limit)
              return (
                <div key={dependency.jarPath}>
                  <button
                    type="button"
                    className="flex h-[21px] w-full items-center gap-1.5 pr-2 text-left text-[9.5px] text-muted-foreground hover:bg-accent/50 hover:text-foreground"
                    style={{ paddingLeft: 32 }}
                    title={dependency.jarPath}
                    onClick={() => {
                      setExpandedJar(isOpen ? null : dependency.jarPath)
                      setSourcesOpen(null)
                    }}
                  >
                    {isOpen ? (
                      <ChevronDown className="size-2.5 shrink-0" />
                    ) : (
                      <ChevronRight className="size-2.5 shrink-0" />
                    )}
                    <Library className="size-2.5 shrink-0 text-muted-foreground/60" />
                    <span className="min-w-0 flex-1 truncate font-mono text-[9px]">
                      {libraryLabel(dependency)}
                    </span>
                  </button>
                  {isOpen ? (
                    <div>
                      <button
                        type="button"
                        className={cn(
                          'flex h-[20px] w-full items-center gap-1.5 pr-2 text-left text-[9px]',
                          hasSources
                            ? 'text-muted-foreground hover:bg-accent/50 hover:text-foreground'
                            : 'cursor-default text-muted-foreground/50'
                        )}
                        style={{ paddingLeft: 46 }}
                        disabled={!hasSources}
                        onClick={() => setSourcesOpen(isSourcesOpen ? null : dependency.jarPath)}
                      >
                        {hasSources ? (
                          isSourcesOpen ? (
                            <ChevronDown className="size-2.5 shrink-0" />
                          ) : (
                            <ChevronRight className="size-2.5 shrink-0" />
                          )
                        ) : (
                          <Package className="size-2.5 shrink-0" />
                        )}
                        <span>
                          {hasSources
                            ? t('javaTooling.maven.sources', 'Sources')
                            : t('javaTooling.maven.noSources', 'no sources')}
                        </span>
                        {hasSources ? (
                          <span className="text-[9px] text-muted-foreground/60">
                            {dependency.sourceFiles.length}
                          </span>
                        ) : null}
                      </button>
                      {isSourcesOpen && hasSources ? (
                        <>
                          {visibleSources.map((filePath) => (
                            <button
                              key={filePath}
                              type="button"
                              className="flex h-[20px] w-full items-center gap-1.5 pr-2 text-left text-[9.5px] text-muted-foreground hover:bg-accent/50 hover:text-foreground"
                              style={{ paddingLeft: 60 }}
                              title={filePath}
                              onClick={() => openSource(filePath)}
                            >
                              <FileCode2 className="size-2.5 shrink-0 text-muted-foreground/60" />
                              <span className="min-w-0 flex-1 truncate">
                                {sourceLabel(filePath)}
                              </span>
                            </button>
                          ))}
                          {dependency.sourceFiles.length > visibleSources.length ? (
                            <button
                              type="button"
                              className="h-[20px] pr-2 text-[9px] text-theme-accent hover:underline"
                              style={{ paddingLeft: 60 }}
                              onClick={() =>
                                setSourceLimits((current) => ({
                                  ...current,
                                  [dependency.jarPath]: limit + SOURCE_PAGE_SIZE
                                }))
                              }
                            >
                              {t('javaTooling.maven.showMoreSources', 'Show more sources')}
                            </button>
                          ) : null}
                        </>
                      ) : null}
                      <div
                        className="flex h-[20px] items-center gap-1.5 pr-2 text-[8.5px] text-muted-foreground/50"
                        style={{ paddingLeft: 46 }}
                        title={dependency.jarPath}
                      >
                        <Package className="size-2.5 shrink-0" />
                        <span className="min-w-0 flex-1 truncate font-mono">
                          {dependency.jarPath}
                        </span>
                      </div>
                    </div>
                  ) : null}
                </div>
              )
            })
          )}
        </>
      ) : null}
    </div>
  )
}
