import type { DrumPatternText } from '../genres/types'
import type { ScaleName } from '../theory'

export type ArrangementPart = 'drums' | 'bass' | 'riff' | 'chords'
export type SectionKind = 'intro' | 'verse' | 'chorus' | 'bridge' | 'break' | 'outro'

export interface NamedProgression {
  id: string
  label: string
  degrees: number[]
}

export interface NamedPhrase<T> {
  id: string
  label: string
  pattern: T
}

export interface SectionSpec {
  kind: SectionKind
  bars: number
  drums: string
  bass: string
  riff: string
  chords: string
  breakdown?: boolean
}

export interface SectionTemplate {
  id: string
  label: string
  sections: SectionSpec[]
}

export interface GenreVariationLibrary {
  progressions: NamedProgression[]
  structures: SectionTemplate[]
  drums: NamedPhrase<DrumPatternText>[]
  bass: NamedPhrase<string>[]
  riffs: NamedPhrase<string>[]
  chords: NamedPhrase<string>[]
}

export interface PhraseSelection {
  section: SectionKind
  drums: string
  bass: string
  riff: string
  chords: string
}

export interface CompatibilityFinding {
  severity: 'positive' | 'warning' | 'error'
  message: string
}

export interface CompatibilityResult {
  score: number
  compatible: boolean
  hardFailures: string[]
  findings: CompatibilityFinding[]
}

export interface Arrangement {
  id: string
  seed: number
  genreId: string
  bpm: number
  root: number
  scale: ScaleName
  progressionId: string
  progression: number[]
  structureId: string
  sections: SectionSpec[]
  compatibility: CompatibilityResult
}
