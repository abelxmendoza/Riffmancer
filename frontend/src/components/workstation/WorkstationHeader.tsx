import type { KeyboardEvent } from 'react'
import type { Project } from '../../types'
import { WORKSPACE_TABS, type CapabilityStatus, type WorkspaceTab } from '../../workstation/types'
import { StatusBadge } from './StatusBadge'

interface WorkstationHeaderProps {
  activeTab: WorkspaceTab
  onSelectTab: (tab: WorkspaceTab) => void
  projects: Project[]
  selectedProject?: Project
  onSelectProject: (project: Project) => void
  serviceStatus: CapabilityStatus
  mobilePerformanceMode: boolean
  onTogglePerformanceMode: () => void
  onExportClick: () => void
}

export function WorkstationHeader({
  activeTab,
  onSelectTab,
  projects,
  selectedProject,
  onSelectProject,
  serviceStatus,
  mobilePerformanceMode,
  onTogglePerformanceMode,
  onExportClick,
}: WorkstationHeaderProps) {
  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault()
      onSelectTab(WORKSPACE_TABS[(index + 1) % WORKSPACE_TABS.length].id)
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault()
      onSelectTab(WORKSPACE_TABS[(index - 1 + WORKSPACE_TABS.length) % WORKSPACE_TABS.length].id)
    }
  }

  return (
    <header className="space-y-3 rounded-3xl border border-foreground/10 bg-surface px-4 py-4 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-primary">Rehearsal OS Workstation</p>
            <div className="mt-0.5 flex flex-wrap items-center gap-2">
              <h1 className="truncate font-display text-xl font-black tracking-tight text-foreground sm:text-2xl">
                {selectedProject ? selectedProject.title : 'Backing Band Session'}
              </h1>
              {projects.length > 0 && (
                <label className="sr-only" htmlFor="workstation-project-select">Active project</label>
              )}
              {projects.length > 0 && (
                <select
                  id="workstation-project-select"
                  aria-label="Active project"
                  value={selectedProject?.id ?? ''}
                  onChange={(event) => {
                    const match = projects.find((item) => item.id === event.target.value)
                    if (match) onSelectProject(match)
                  }}
                  className="max-w-[220px] rounded-full border border-foreground/15 bg-background px-3 py-1 text-xs font-semibold text-foreground"
                >
                  {projects.map((project) => (
                    <option key={project.id} value={project.id}>{project.title}</option>
                  ))}
                </select>
              )}
            </div>
          </div>
          <span className="rounded-full border border-foreground/10 bg-background/70 px-2.5 py-1 text-[11px] font-semibold text-foreground/60">
            Saved locally
          </span>
          <StatusBadge status={serviceStatus} />
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onTogglePerformanceMode}
            aria-pressed={mobilePerformanceMode}
            className={`rounded-full border px-3 py-1.5 text-xs font-black uppercase tracking-wider transition md:hidden ${
              mobilePerformanceMode
                ? 'border-primary bg-primary text-background'
                : 'border-foreground/15 text-foreground/70 hover:text-foreground'
            }`}
          >
            {mobilePerformanceMode ? 'Performance' : 'Full view'}
          </button>
          <button
            type="button"
            onClick={onExportClick}
            className="rounded-full border border-primary/40 bg-primary/10 px-4 py-1.5 text-xs font-black uppercase tracking-wider text-primary transition hover:bg-primary hover:text-background"
          >
            Export
          </button>
        </div>
      </div>

      {/* Desktop visible workspace tabs (never hamburger-only) */}
      <div
        role="tablist"
        aria-label="Workstation spaces"
        className="hidden items-center gap-1.5 border-t border-foreground/10 pt-3 md:flex"
      >
        {WORKSPACE_TABS.map((tab, index) => {
          const active = tab.id === activeTab
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`workspace-tab-${tab.id}`}
              aria-selected={active}
              aria-controls={`workspace-panel-${tab.id}`}
              tabIndex={active ? 0 : -1}
              onClick={() => onSelectTab(tab.id)}
              onKeyDown={(event) => handleTabKeyDown(event, index)}
              className={`rounded-full px-5 py-2 text-xs font-black uppercase tracking-[0.16em] transition ${
                active
                  ? 'bg-primary text-background shadow-[0_0_24px_rgba(163,230,53,0.22)]'
                  : 'text-foreground/60 hover:bg-foreground/5 hover:text-foreground'
              }`}
            >
              {tab.label}
            </button>
          )
        })}
        <span className="ml-auto text-xs text-foreground/45">
          {WORKSPACE_TABS.find((tab) => tab.id === activeTab)?.description}
        </span>
      </div>

      {/* Mobile workspace switcher when not in Performance mode */}
      {!mobilePerformanceMode && (
        <div
          role="tablist"
          aria-label="Mobile workstation spaces"
          className="flex flex-wrap items-center gap-1.5 border-t border-foreground/10 pt-3 md:hidden"
        >
          {WORKSPACE_TABS.map((tab) => {
            const active = tab.id === activeTab
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectTab(tab.id)}
                className={`rounded-full px-3.5 py-1.5 text-[11px] font-black uppercase tracking-wider transition ${
                  active ? 'bg-primary text-background' : 'border border-foreground/15 text-foreground/65'
                }`}
              >
                {tab.label}
              </button>
            )
          })}
        </div>
      )}
    </header>
  )
}
