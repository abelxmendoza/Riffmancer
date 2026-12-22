export interface LoopRegion {
  enabled: boolean
  startSeconds: number
  endSeconds: number
}

export interface PracticeMarker {
  id: string
  label: string
  timeSeconds: number
}

export interface PracticeProjectState {
  version: 1
  projectId: string
  loop: LoopRegion | null
  markers: PracticeMarker[]
  playbackRate: number
  pitchSemitones: number
  metronomeEnabled: boolean
  metronomeBpm: number
}

export interface WorkspaceManifest {
  schemaVersion: 1
  revision: number
  projectId: string
  updatedAt: string | null
  practice: PracticeProjectState
}

export interface WorkspaceUpdate {
  expectedRevision: number
  practice: PracticeProjectState
}

export type PracticeSaveStatus = 'idle' | 'saving' | 'saved' | 'error' | 'conflict'

export type StemFocusPresetId =
  | 'full-mix'
  | 'mute-bass'
  | 'mute-vocals'
  | 'mute-drums'
  | 'mute-other'
  | 'solo-bass'
  | 'solo-vocals'
  | 'vocals-down'
  | 'vocal-boost'
