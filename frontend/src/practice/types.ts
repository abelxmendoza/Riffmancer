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
