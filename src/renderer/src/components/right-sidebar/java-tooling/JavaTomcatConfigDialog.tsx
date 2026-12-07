import { useEffect, useRef, useState } from 'react'
import { Loader2, X } from 'lucide-react'
import type {
  JavaRunConfiguration,
  JavaSpringBootConfiguration
} from '../../../../../shared/java-tooling/run/java-run-configuration'
import type { JavaMavenSettings } from '../../../../../shared/java-tooling/maven/maven-settings'
import type { JavaRuntimeCandidates } from '../../../../../shared/java-tooling/run/java-runtime-candidate'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import { IdeaIcon } from '@/components/icons/IdeaIcon'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogTitle
} from '@/components/ui/dialog'
import { useTranslate } from '@/i18n/use-translate'
import { useJavaTooling } from './java-tooling-context'
import { JavaConfigSidebar, type JavaConfigSection } from './JavaConfigSidebar'
import { JavaMavenSettingsPane } from './JavaMavenSettingsPane'
import { JavaSpringBootConfigForm } from './JavaSpringBootConfigForm'
import { JavaTomcatConfigForm } from './JavaTomcatConfigForm'
import { JavaTomcatSecondaryTabs } from './JavaTomcatSecondaryTabs'
import { JavaTomcatTabs, type JavaTomcatTab } from './JavaTomcatTabs'
import type { JavaConfigEnvironmentRow } from './JavaConfigEnvironmentEditor'

function envRowsOf(environment: Record<string, string> | undefined): JavaConfigEnvironmentRow[] {
  return Object.entries(environment ?? {}).map(([key, value]) => ({
    id: createNonSecureContextUuid(),
    key,
    value
  }))
}

function envMapOf(rows: JavaConfigEnvironmentRow[]): Record<string, string> {
  return Object.fromEntries(
    rows.map((row) => [row.key.trim(), row.value]).filter(([key]) => key.length > 0)
  )
}

function parsePort(value: string): number | null {
  const port = Number(value)
  return Number.isInteger(port) && port > 0 && port < 65536 ? port : null
}

export function JavaTomcatConfigDialog(): React.JSX.Element | null {
  const t = useTranslate()
  const panel = useJavaTooling()
  const [section, setSection] = useState<JavaConfigSection>('tomcat')
  const [tab, setTab] = useState<JavaTomcatTab>('server')
  const [draft, setDraft] = useState<JavaRunConfiguration | null>(panel.config)
  const [envRows, setEnvRows] = useState<JavaConfigEnvironmentRow[]>([])
  const [springEnvRows, setSpringEnvRows] = useState<JavaConfigEnvironmentRow[]>([])
  const [mavenDraft, setMavenDraft] = useState<JavaMavenSettings | null>(null)
  const [runtimes, setRuntimes] = useState<JavaRuntimeCandidates>({ jdks: [], tomcats: [] })
  const [ports, setPorts] = useState({
    tomcatHttp: '',
    tomcatDebug: '',
    springHttp: '',
    springDebug: ''
  })
  const [saving, setSaving] = useState(false)
  const [pickingTomcat, setPickingTomcat] = useState(false)
  const [pickingJdk, setPickingJdk] = useState(false)
  const [pickingMavenHome, setPickingMavenHome] = useState(false)
  const [pickingRepository, setPickingRepository] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [dialogSize, setDialogSize] = useState({ width: 1120, height: 760 })
  const resizeState = useRef<{ x: number; y: number; width: number; height: number } | null>(null)

  useEffect(() => {
    if (!panel.configDialogOpen) {
      return
    }
    const config = panel.config
    setDraft(config)
    setEnvRows(envRowsOf(config?.environmentVariables))
    setSpringEnvRows(envRowsOf(config?.springBoot?.environmentVariables))
    setPorts({
      tomcatHttp: config ? String(config.httpPort) : '',
      tomcatDebug: config ? String(config.debugPort) : '',
      springHttp: config?.springBoot ? String(config.springBoot.httpPort) : '',
      springDebug: config?.springBoot ? String(config.springBoot.debugPort) : ''
    })
    setSection(config?.activeTarget === 'spring-boot' ? 'spring-boot' : 'tomcat')
    setTab('server')
    setError(null)
    setMavenDraft(null)
    if (panel.worktreeId && panel.rootPath) {
      void window.api.javaTooling
        .getMavenSettings({ worktreeId: panel.worktreeId, rootPath: panel.rootPath })
        .then(setMavenDraft)
        .catch(() => setMavenDraft(null))
      void window.api.javaTooling
        .discoverRuntimes({ worktreeId: panel.worktreeId, rootPath: panel.rootPath })
        .then(setRuntimes)
        .catch(() => setRuntimes({ jdks: [], tomcats: [] }))
    }
  }, [panel.config, panel.configDialogOpen, panel.rootPath, panel.worktreeId])

  if (!panel.configDialogOpen) {
    return null
  }

  const update = <Key extends keyof JavaRunConfiguration>(
    key: Key,
    value: JavaRunConfiguration[Key]
  ): void => {
    setDraft((current) => (current ? { ...current, [key]: value } : current))
  }

  const updateSpring = <Key extends keyof JavaSpringBootConfiguration>(
    key: Key,
    value: JavaSpringBootConfiguration[Key]
  ): void => {
    setDraft((current) => {
      if (!current?.springBoot) {
        return current
      }
      return { ...current, springBoot: { ...current.springBoot, [key]: value } }
    })
  }

  const browseTomcat = async (): Promise<void> => {
    setPickingTomcat(true)
    const picked = await window.api.shell
      .pickDirectory({ defaultPath: draft?.tomcatHome || undefined })
      .catch(() => null)
    setPickingTomcat(false)
    if (picked) {
      update('tomcatHome', picked)
    }
  }

  const browseJdk = async (): Promise<void> => {
    const defaultPath =
      section === 'tomcat' ? draft?.jdkHome || undefined : draft?.springBoot?.jdkHome || undefined
    setPickingJdk(true)
    const picked = await window.api.shell.pickDirectory({ defaultPath }).catch(() => null)
    setPickingJdk(false)
    if (!picked) {
      return
    }
    if (section === 'tomcat') {
      update('jdkHome', picked)
    } else {
      updateSpring('jdkHome', picked)
    }
  }

  const updateMaven = <Key extends keyof JavaMavenSettings>(
    key: Key,
    value: JavaMavenSettings[Key]
  ): void => {
    setMavenDraft((current) => (current ? { ...current, [key]: value } : current))
  }

  const browseMavenHome = async (): Promise<void> => {
    setPickingMavenHome(true)
    const picked = await window.api.shell
      .pickDirectory({ defaultPath: mavenDraft?.mavenHome || undefined })
      .catch(() => null)
    setPickingMavenHome(false)
    if (picked) {
      updateMaven('mavenHome', picked)
    }
  }

  const browseRepository = async (): Promise<void> => {
    setPickingRepository(true)
    const picked = await window.api.shell
      .pickDirectory({ defaultPath: mavenDraft?.localRepository || undefined })
      .catch(() => null)
    setPickingRepository(false)
    if (picked) {
      updateMaven('localRepository', picked)
    }
  }

  const beginResize = (event: React.PointerEvent<HTMLDivElement>): void => {
    event.preventDefault()
    event.stopPropagation()
    resizeState.current = {
      x: event.clientX,
      y: event.clientY,
      width: dialogSize.width,
      height: dialogSize.height
    }
    const onMove = (moveEvent: PointerEvent): void => {
      const start = resizeState.current
      if (!start) {
        return
      }
      const width = Math.min(
        Math.max(720, start.width + moveEvent.clientX - start.x),
        window.innerWidth - 32
      )
      const height = Math.min(
        Math.max(520, start.height + moveEvent.clientY - start.y),
        window.innerHeight - 32
      )
      setDialogSize({ width, height })
    }
    const onUp = (): void => {
      resizeState.current = null
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const save = async (): Promise<void> => {
    if (section === 'maven') {
      if (!mavenDraft || !panel.worktreeId || !panel.rootPath) {
        return
      }
      setSaving(true)
      const saved = await window.api.javaTooling
        .saveMavenSettings({
          worktreeId: panel.worktreeId,
          rootPath: panel.rootPath,
          settings: { ...mavenDraft, worktreeId: panel.worktreeId }
        })
        .catch(() => null)
      setSaving(false)
      if (saved) {
        panel.setConfigDialogOpen(false)
        void panel.resolveMaven()
      }
      return
    }
    if (!draft) {
      return
    }
    const httpPort = parsePort(ports.tomcatHttp)
    const debugPort = parsePort(ports.tomcatDebug)
    const springHttpPort = parsePort(ports.springHttp)
    const springDebugPort = parsePort(ports.springDebug)
    if (section === 'tomcat' && (httpPort === null || debugPort === null)) {
      setError(t('javaTooling.config.portError', 'Ports must be greater than 0.'))
      return
    }
    if (section === 'spring-boot' && (springHttpPort === null || springDebugPort === null)) {
      setError(t('javaTooling.config.portError', 'Ports must be greater than 0.'))
      return
    }
    setSaving(true)
    const springBoot = draft.springBoot
      ? {
          ...draft.springBoot,
          httpPort: springHttpPort ?? draft.springBoot.httpPort,
          debugPort: springDebugPort ?? draft.springBoot.debugPort,
          environmentVariables: envMapOf(springEnvRows)
        }
      : undefined
    const saved = await panel.saveConfig({
      ...draft,
      activeTarget: section === 'spring-boot' ? 'spring-boot' : 'tomcat',
      httpPort: httpPort ?? draft.httpPort,
      debugPort: debugPort ?? draft.debugPort,
      environmentVariables: envMapOf(envRows),
      springBoot
    })
    setSaving(false)
    if (saved) {
      panel.setConfigDialogOpen(false)
    }
  }

  const module = panel.model?.modules[0]
  return (
    <Dialog open={panel.configDialogOpen} onOpenChange={panel.setConfigDialogOpen}>
      <DialogContent
        size="flush"
        showCloseButton={false}
        className="flex flex-col overflow-hidden sm:max-w-[calc(100vw-2rem)]"
        style={{
          width: `min(${dialogSize.width}px, calc(100vw - 2rem))`,
          height: `min(${dialogSize.height}px, calc(100vh - 2rem))`
        }}
      >
        <DialogTitle className="sr-only">
          {t('javaTooling.config.title', 'Run/Debug Configurations')}
        </DialogTitle>
        <div className="flex items-center gap-2 border-b border-border px-4 py-3">
          <IdeaIcon name="mavenProject" size={16} />
          <span className="text-xs font-semibold">
            {t('javaTooling.config.title', 'Run/Debug Configurations')}
          </span>
          <DialogClose asChild>
            <Button size="icon-xs" variant="ghost" className="ml-auto">
              <X />
            </Button>
          </DialogClose>
        </div>

        <div className="flex min-h-0 flex-1">
          <JavaConfigSidebar
            section={section}
            onSelect={setSection}
            springBootName={
              draft?.springBoot?.name ?? t('javaTooling.config.demo', 'DemoApplication')
            }
          />

          <div className="flex min-w-0 flex-1 flex-col">
            {section === 'tomcat' ? (
              <>
                <JavaTomcatTabs tab={tab} onSelect={setTab} />
                <div className="scrollbar-sleek min-h-0 flex-1 overflow-auto px-5 py-4">
                  {!draft ? (
                    <div className="flex h-48 items-center justify-center gap-2 text-xs text-muted-foreground">
                      <Loader2 className="size-4 animate-spin" />
                      {t('javaTooling.config.loading', 'Loading configuration…')}
                    </div>
                  ) : tab === 'server' ? (
                    <JavaTomcatConfigForm
                      draft={draft}
                      update={update}
                      envRows={envRows}
                      setEnvRows={setEnvRows}
                      httpPort={ports.tomcatHttp}
                      debugPort={ports.tomcatDebug}
                      onHttpPortChange={(value) =>
                        setPorts((current) => ({ ...current, tomcatHttp: value }))
                      }
                      onDebugPortChange={(value) =>
                        setPorts((current) => ({ ...current, tomcatDebug: value }))
                      }
                      pickingTomcat={pickingTomcat}
                      pickingJdk={pickingJdk}
                      onBrowseTomcat={() => void browseTomcat()}
                      onBrowseJdk={() => void browseJdk()}
                      module={module}
                      tomcatCandidates={runtimes.tomcats}
                      jdkCandidates={runtimes.jdks}
                    />
                  ) : (
                    <JavaTomcatSecondaryTabs
                      tab={tab === 'deployment' ? 'deployment' : 'startup'}
                      draft={draft}
                      update={update}
                      debugPort={ports.tomcatDebug}
                      onDebugPortChange={(value) =>
                        setPorts((current) => ({ ...current, tomcatDebug: value }))
                      }
                      module={module}
                    />
                  )}
                </div>
              </>
            ) : section === 'maven' ? (
              <JavaMavenSettingsPane
                draft={mavenDraft}
                update={updateMaven}
                pickingMavenHome={pickingMavenHome}
                pickingRepository={pickingRepository}
                onBrowseMavenHome={() => void browseMavenHome()}
                onBrowseRepository={() => void browseRepository()}
              />
            ) : draft?.springBoot ? (
              <div className="scrollbar-sleek min-h-0 flex-1 overflow-auto px-5 py-4">
                <JavaSpringBootConfigForm
                  draft={draft.springBoot}
                  update={updateSpring}
                  envRows={springEnvRows}
                  setEnvRows={setSpringEnvRows}
                  httpPort={ports.springHttp}
                  debugPort={ports.springDebug}
                  onHttpPortChange={(value) =>
                    setPorts((current) => ({ ...current, springHttp: value }))
                  }
                  onDebugPortChange={(value) =>
                    setPorts((current) => ({ ...current, springDebug: value }))
                  }
                  pickingJdk={pickingJdk}
                  onBrowseJdk={() => void browseJdk()}
                  module={module}
                  jdkCandidates={runtimes.jdks}
                />
              </div>
            ) : null}

            {error ? <div className="px-4 pb-1 text-[10px] text-destructive">{error}</div> : null}
            <DialogFooter variant="bar">
              <DialogClose asChild>
                <Button variant="outline" size="sm">
                  {t('javaTooling.config.cancel', 'Cancel')}
                </Button>
              </DialogClose>
              <Button size="sm" onClick={() => void save()} disabled={!draft || saving}>
                {saving ? <Loader2 className="animate-spin" /> : null}
                {t('javaTooling.config.save', 'Save')}
              </Button>
            </DialogFooter>
          </div>
        </div>
        <div
          className="absolute right-0 bottom-0 z-20 flex size-4 cursor-nwse-resize items-end justify-end p-0.5"
          aria-hidden
          onPointerDown={beginResize}
        >
          <span className="block size-2 border-r-2 border-b-2 border-muted-foreground/40" />
        </div>
      </DialogContent>
    </Dialog>
  )
}
