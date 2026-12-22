import { useCallback, useEffect, useState } from 'react'
import { OPEN_CREATE_SUBVIEW_EVENT } from '../../assistant/bus'
import { hrefFor, workspaceForRoute, type Route } from '../../lib/route'
import { getSeparation, listProjects, uploadProject } from '../../services/api'
import { consumePendingProjectId, PROJECT_INGESTED_EVENT, SELECT_PROJECT_EVENT } from '../../takes/store'
import type { Project, SeparationJob } from '../../types'
import { loadWorkstationPrefs, saveWorkstationPrefs } from '../../workstation/state'
import { projectTransport } from '../../workstation/transport'
import type { CapabilityStatus, CountInBars, CreateSubview, WorkstationPrefs, WorkspaceTab } from '../../workstation/types'
import { BeatMaker } from '../beatmaker/BeatMaker'
import { SeparationWorkspace } from '../SeparationWorkspace'
import { CreateWorkspace } from './CreateWorkspace'
import { GlobalTransport } from './GlobalTransport'
import { MixWorkspace } from './MixWorkspace'
import { PracticeWorkspace } from './PracticeWorkspace'
import { ToolsWorkspace } from './ToolsWorkspace'
import { WorkstationHeader } from './WorkstationHeader'

function useIsMobile(): boolean {
  const [mobile, setMobile] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
    return window.matchMedia('(max-width: 767px)').matches
  })

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const query = window.matchMedia('(max-width: 767px)')
    const onChange = (event: MediaQueryListEvent) => setMobile(event.matches)
    setMobile(query.matches)
    if (typeof query.addEventListener === 'function') {
      query.addEventListener('change', onChange)
      return () => query.removeEventListener('change', onChange)
    }
    return undefined
  }, [])

  return mobile
}

export function WorkstationShell({ route }: { route: Route }) {
  const routeTab = workspaceForRoute(route)
  const isMobile = useIsMobile()
  const [prefs, setPrefs] = useState<WorkstationPrefs>(() => {
    const loaded = loadWorkstationPrefs()
    return routeTab ? { ...loaded, activeTab: routeTab } : loaded
  })

  const [projects, setProjects] = useState<Project[]>([])
  const [selected, setSelected] = useState<Project>()
  const [loadingProjects, setLoadingProjects] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [progress, setProgress] = useState(0)
  const [projectError, setProjectError] = useState<string>()
  const [backendReachable, setBackendReachable] = useState<boolean | null>(null)
  const [separationJob, setSeparationJob] = useState<SeparationJob | null>(null)

  const activeTab: WorkspaceTab = routeTab ?? prefs.activeTab

  useEffect(() => {
    projectTransport.setLoopEnabled(prefs.loopEnabled)
    projectTransport.setCountInBars(prefs.countInBars)
  }, [prefs.loopEnabled, prefs.countInBars])

  useEffect(() => {
    saveWorkstationPrefs({
      ...prefs,
      activeTab,
      selectedProjectId: selected?.id ?? prefs.selectedProjectId,
    })
  }, [prefs, activeTab, selected?.id])

  useEffect(() => {
    const pendingId = consumePendingProjectId()
    const preferredId = pendingId ?? loadWorkstationPrefs().selectedProjectId
    listProjects()
      .then((items) => {
        setProjects(items)
        setBackendReachable(true)
        setSelected((preferredId ? items.find((item) => item.id === preferredId) : undefined) ?? items[0])
      })
      .catch((reason: unknown) => {
        setBackendReachable(false)
        setProjectError(reason instanceof Error ? reason.message : 'Could not load the project library.')
      })
      .finally(() => setLoadingProjects(false))
  }, [])

  useEffect(() => {
    if (!selected) {
      setSeparationJob(null)
      return
    }
    let cancelled = false
    getSeparation(selected.id)
      .then((job) => { if (!cancelled) setSeparationJob(job) })
      .catch(() => { if (!cancelled) setSeparationJob(null) })
    return () => { cancelled = true }
  }, [selected?.id, activeTab])

  useEffect(() => {
    const onIngested = (event: Event) => {
      const project = (event as CustomEvent<Project>).detail
      if (!project) return
      setProjects((current) => [project, ...current.filter((item) => item.id !== project.id)])
      setSelected(project)
      setBackendReachable(true)
    }
    const onSelect = (event: Event) => {
      const projectId = (event as CustomEvent<string>).detail
      if (!projectId) return
      setProjects((current) => {
        const match = current.find((item) => item.id === projectId)
        if (match) setSelected(match)
        return current
      })
    }
    const onOpenCreateSubview = (event: Event) => {
      const next = (event as CustomEvent<CreateSubview | undefined>).detail
      if (next === 'band' || next === 'arrangement' || next === 'tracks') {
        setPrefs((current) => ({ ...current, activeTab: 'create', createSubview: next }))
      }
    }
    window.addEventListener(PROJECT_INGESTED_EVENT, onIngested)
    window.addEventListener(SELECT_PROJECT_EVENT, onSelect)
    window.addEventListener(OPEN_CREATE_SUBVIEW_EVENT, onOpenCreateSubview)
    return () => {
      window.removeEventListener(PROJECT_INGESTED_EVENT, onIngested)
      window.removeEventListener(SELECT_PROJECT_EVENT, onSelect)
      window.removeEventListener(OPEN_CREATE_SUBVIEW_EVENT, onOpenCreateSubview)
    }
  }, [])

  const selectTab = useCallback((tab: WorkspaceTab) => {
    setPrefs((current) => ({ ...current, activeTab: tab }))
    const targetHash = hrefFor(tab)
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash
    }
  }, [])

  const handleUpload = async (file: File) => {
    setUploading(true)
    setProgress(0)
    setProjectError(undefined)
    try {
      const project = await uploadProject(file, setProgress)
      setProjects((current) => [project, ...current])
      setSelected(project)
      setBackendReachable(true)
    } catch (reason) {
      setProjectError(reason instanceof Error ? reason.message : 'Upload failed.')
    } finally {
      setUploading(false)
    }
  }

  const separationStatus: CapabilityStatus = separationJob?.status === 'queued' || separationJob?.status === 'running'
    ? 'processing-locally'
    : backendReachable === false
      ? 'optional-not-installed'
      : 'ready-locally'

  const handleLoopChange = (loopEnabled: boolean) => setPrefs((current) => ({ ...current, loopEnabled }))
  const handleCountInChange = (countInBars: CountInBars) => setPrefs((current) => ({ ...current, countInBars }))
  const handleCreateSubview = (createSubview: CreateSubview) => setPrefs((current) => ({ ...current, createSubview }))
  const handleTogglePerformance = () => setPrefs((current) => ({ ...current, mobilePerformanceMode: !current.mobilePerformanceMode }))

  return (
    <div className="space-y-4">
      <WorkstationHeader
        activeTab={activeTab}
        onSelectTab={selectTab}
        projects={projects}
        selectedProject={selected}
        onSelectProject={setSelected}
        serviceStatus={separationStatus}
        mobilePerformanceMode={prefs.mobilePerformanceMode}
        onTogglePerformanceMode={handleTogglePerformance}
        onExportClick={() => selectTab('mix')}
      />

      <GlobalTransport
        hasProject={Boolean(selected)}
        onLoopChange={handleLoopChange}
        onCountInChange={handleCountInChange}
      />

      {isMobile && prefs.mobilePerformanceMode ? (
        <section aria-label="Performance mode" className="space-y-4">
          <div className="flex items-center justify-between rounded-2xl border border-primary/25 bg-primary/5 px-4 py-2.5 text-xs">
            <span className="font-bold text-primary">Performance mode</span>
            <button
              type="button"
              onClick={handleTogglePerformance}
              className="font-black uppercase tracking-wider text-foreground/75 underline hover:text-foreground"
            >
              All workspaces →
            </button>
          </div>
          {activeTab === 'practice' && selected ? (
            <SeparationWorkspace project={selected} />
          ) : (
            <BeatMaker progressiveDisclosure />
          )}
        </section>
      ) : (
        <>
          {activeTab === 'create' && (
            <CreateWorkspace subview={prefs.createSubview} onSubviewChange={handleCreateSubview} />
          )}
          {activeTab === 'practice' && (
            <PracticeWorkspace
              projects={projects}
              selected={selected}
              loading={loadingProjects}
              uploading={uploading}
              progress={progress}
              error={projectError}
              onSelect={setSelected}
              onUpload={handleUpload}
            />
          )}
          {activeTab === 'mix' && (
            <MixWorkspace
              project={selected}
              job={separationJob}
              onGoToPractice={() => selectTab('practice')}
              onGoToCreate={() => selectTab('create')}
            />
          )}
          {activeTab === 'tools' && (
            <ToolsWorkspace
              separationStatus={separationStatus}
              onImportFromSuno={() => selectTab('practice')}
              onOpenMixExport={() => selectTab('mix')}
            />
          )}
        </>
      )}
    </div>
  )
}
