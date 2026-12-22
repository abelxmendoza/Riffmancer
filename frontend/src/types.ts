export interface AudioMetadata {
  duration_seconds: number
  format_name: string
  codec_name: string
  sample_rate: number
  channels: number
  bit_rate: number | null
  size_bytes: number
}

export interface Project {
  id: string
  title: string
  original_filename: string
  stored_filename: string
  content_type: string
  sha256: string
  created_at: string
  audio: AudioMetadata
}

export type StemName = 'vocals' | 'drums' | 'bass' | 'other'
export type SeparationStatus = 'queued' | 'running' | 'completed' | 'failed' | 'interrupted'

export interface StemMetadata {
  name: StemName
  label: string
  filename: string
  audio: AudioMetadata
}

export interface SeparationJob {
  id: string
  project_id: string
  provider: string
  status: SeparationStatus
  stage: string
  progress: number | null
  error_code: string | null
  error_message: string | null
  created_at: string
  started_at: string | null
  finished_at: string | null
  stems: Partial<Record<StemName, StemMetadata>>
}

export type AnalysisTaskStatus = 'completed' | 'failed'

export interface TempoResult {
  status: AnalysisTaskStatus
  bpm: number | null
  confidence: number
  beats: number[]
  provider: string
  version: string
  error_message: string | null
}

export interface ChordEvent {
  start_seconds: number
  end_seconds: number
  label: string
  confidence: number
}

export interface KeyChordResult {
  status: AnalysisTaskStatus
  key: string | null
  root: string | null
  mode: 'major' | 'minor' | null
  confidence: number
  chords: ChordEvent[]
  provider: string
  version: string
  error_message: string | null
}

export interface SectionSegment {
  id: string
  label: string
  start_seconds: number
  end_seconds: number
  confidence: number
}

export interface SectionResult {
  status: AnalysisTaskStatus
  sections: SectionSegment[]
  provider: string
  version: string
  error_message: string | null
}

export interface ProjectAnalysis {
  schema_version: 1
  project_id: string
  analyzed_at: string
  duration_seconds: number
  tempo: TempoResult
  harmony: KeyChordResult
  sections: SectionResult
}
