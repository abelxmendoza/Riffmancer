import type { WorkspaceTab } from '../lib/route'

export type { WorkspaceTab }

export type CreateSubview = 'band' | 'arrangement' | 'tracks'
export type CountInBars = 0 | 1 | 2
export type TransportSource = 'band' | 'project'

export type CapabilityStatus =
  | 'ready-locally'
  | 'optional-not-installed'
  | 'model-download-required'
  | 'processing-locally'
  | 'cloud-assisted'
  | 'external-service'
  | 'experimental'

export const CAPABILITY_LABELS: Record<CapabilityStatus, string> = {
  'ready-locally': 'Ready locally',
  'optional-not-installed': 'Optional component not installed',
  'model-download-required': 'Model download required',
  'processing-locally': 'Processing locally',
  'cloud-assisted': 'Cloud-assisted',
  'external-service': 'External service',
  experimental: 'Experimental',
}

export interface WorkstationPrefs {
  activeTab: WorkspaceTab
  createSubview: CreateSubview
  selectedProjectId: string | null
  loopEnabled: boolean
  countInBars: CountInBars
  mobilePerformanceMode: boolean
}

export const WORKSPACE_TABS: ReadonlyArray<{ id: WorkspaceTab; label: string; description: string }> = [
  { id: 'create', label: 'Create', description: 'Backing band, arrangement, and tracks' },
  { id: 'practice', label: 'Practice', description: 'Song map, stems, chart, tuner, and takes' },
  { id: 'mix', label: 'Mix', description: 'Channel levels, mute/solo, and export' },
  { id: 'tools', label: 'Tools', description: 'External handoffs and local engines' },
]
