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

export interface TranscribedNoteEvent {
  start_seconds: number
  end_seconds: number
  pitch_midi: number
  /** Model strength 0–1; confidence-like, not certainty. */
  amplitude: number
}

export interface TranscriptionJob {
  id: string
  project_id: string
  stem: StemName
  provider: string
  status: SeparationStatus
  stage: string
  progress: number | null
  error_code: string | null
  error_message: string | null
  created_at: string
  started_at: string | null
  finished_at: string | null
  note_count: number | null
  notes: TranscribedNoteEvent[]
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

export type AnalysisJobStatus = 'queued' | 'running' | 'completed' | 'failed' | 'interrupted'

export interface AnalysisJob {
  id: string
  project_id: string
  provider: string
  status: AnalysisJobStatus
  stage: string
  created_at: string
  started_at: string | null
  finished_at: string | null
  error_code: string | null
  error_message: string | null
  result: ProjectAnalysis | null
}

export interface WorkspacePracticePayload {
  loop: { enabled: boolean; start_seconds: number; end_seconds: number } | null
  markers: Array<{ id: string; label: string; time_seconds: number }>
  playback_rate: number
  pitch_semitones: number
  metronome_enabled: boolean
  metronome_bpm: number
}

export interface WorkspaceManifestPayload {
  schema_version: 1
  revision: number
  project_id: string
  updated_at: string
  practice: WorkspacePracticePayload
}

export type LyricsSourceAudio = 'vocals_stem' | 'original_mix'

export interface LyricWord {
  start_seconds: number
  end_seconds: number
  word: string
  confidence: number
}

export interface LyricLine {
  id: string
  start_seconds: number
  end_seconds: number
  text: string
  confidence: number
  edited: boolean
  words: LyricWord[]
}

export interface ProjectLyrics {
  schema_version: 1
  project_id: string
  extracted_at: string
  source_audio: LyricsSourceAudio
  provider: string
  model: string
  language: string | null
  edited: boolean
  lines: LyricLine[]
}

export type ChartTarget = 'bass' | 'guitar'
export type ChartSourceAudio = 'bass_stem' | 'other_stem' | 'original_mix'

export interface TranscribedNote {
  id: string
  start_seconds: number
  end_seconds: number
  pitch_midi: number
  confidence: number
  edited: boolean
  string_index: number | null
  fret: number | null
}

export interface ProjectChart {
  schema_version: 1
  project_id: string
  target: ChartTarget
  tuning_id: string
  transcribed_at: string
  source_audio: ChartSourceAudio
  provider: string
  model_version: string
  basic_pitch_available: boolean
  edited: boolean
  notes: TranscribedNote[]
}
