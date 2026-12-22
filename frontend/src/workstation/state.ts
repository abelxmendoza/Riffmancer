import type { CountInBars, CreateSubview, WorkstationPrefs, WorkspaceTab } from './types'

export const WORKSTATION_STORAGE_KEY = 'riffmancer.workstation.prefs'

export const DEFAULT_WORKSTATION_PREFS: Readonly<WorkstationPrefs> = Object.freeze({
  activeTab: 'create',
  createSubview: 'band',
  selectedProjectId: null,
  loopEnabled: true,
  countInBars: 0,
  mobilePerformanceMode: true,
})

const VALID_TABS = new Set<WorkspaceTab>(['create', 'practice', 'mix', 'tools'])
const VALID_SUBVIEWS = new Set<CreateSubview>(['band', 'arrangement', 'tracks'])
const VALID_COUNT_IN = new Set<CountInBars>([0, 1, 2])

function defaultStorage(): Storage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage
  } catch {
    return undefined
  }
}

export function loadWorkstationPrefs(storage: Pick<Storage, 'getItem'> | undefined = defaultStorage()): WorkstationPrefs {
  try {
    const raw = storage?.getItem(WORKSTATION_STORAGE_KEY)
    if (!raw) return { ...DEFAULT_WORKSTATION_PREFS }
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ...DEFAULT_WORKSTATION_PREFS }
    }
    const candidate = parsed as Partial<WorkstationPrefs>
    return {
      activeTab: candidate.activeTab && VALID_TABS.has(candidate.activeTab) ? candidate.activeTab : DEFAULT_WORKSTATION_PREFS.activeTab,
      createSubview: candidate.createSubview && VALID_SUBVIEWS.has(candidate.createSubview) ? candidate.createSubview : DEFAULT_WORKSTATION_PREFS.createSubview,
      selectedProjectId: typeof candidate.selectedProjectId === 'string' && candidate.selectedProjectId.length > 0 ? candidate.selectedProjectId : null,
      loopEnabled: typeof candidate.loopEnabled === 'boolean' ? candidate.loopEnabled : DEFAULT_WORKSTATION_PREFS.loopEnabled,
      countInBars: candidate.countInBars !== undefined && VALID_COUNT_IN.has(candidate.countInBars) ? candidate.countInBars : DEFAULT_WORKSTATION_PREFS.countInBars,
      mobilePerformanceMode: typeof candidate.mobilePerformanceMode === 'boolean' ? candidate.mobilePerformanceMode : DEFAULT_WORKSTATION_PREFS.mobilePerformanceMode,
    }
  } catch {
    return { ...DEFAULT_WORKSTATION_PREFS }
  }
}

export function saveWorkstationPrefs(
  prefs: WorkstationPrefs,
  storage: Pick<Storage, 'setItem'> | undefined = defaultStorage(),
): void {
  try {
    storage?.setItem(WORKSTATION_STORAGE_KEY, JSON.stringify(prefs))
  } catch {
    // Storage full or unavailable.
  }
}
