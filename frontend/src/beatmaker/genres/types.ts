import type { DriveType } from '../../audio/drive'
import type { ChordVoicing, ScaleName } from '../theory'
import type { GenreVariationLibrary } from '../arrangement/types'

export type { GenreVariationLibrary } from '../arrangement/types'

export const DRUM_VOICES = ['kick', 'snare', 'clap', 'rim', 'closedHat', 'openHat', 'ride', 'crash', 'tomHigh', 'tomLow'] as const
export type DrumVoice = (typeof DRUM_VOICES)[number]

export const DRUM_LABELS: Record<DrumVoice, string> = {
  kick: 'Kick',
  snare: 'Snare',
  clap: 'Clap',
  rim: 'Rim',
  closedHat: 'Hi-hat',
  openHat: 'Open hat',
  ride: 'Ride',
  crash: 'Crash',
  tomHigh: 'High tom',
  tomLow: 'Floor tom',
}

/**
 * A drum pattern written as one 16-character string per drum (one character per 16th note).
 * `X` = accent, `x` = normal hit, `o` = ghost note, `.` = rest.
 */
export type DrumPatternText = Partial<Record<DrumVoice, string>>

export type SynthWave = 'sine' | 'triangle' | 'sawtooth' | 'square' | 'fatsawtooth' | 'fatsquare' | 'fattriangle'

/** Everything the synthesizer needs to make one sound. Shared by bass, chords, and the playable lead. */
export interface SynthPatch {
  name: string
  wave: SynthWave
  /** Detune spread in cents for the "fat" waves (several stacked oscillators). */
  spread: number
  /** Shifts every note by whole octaves. */
  octave: number
  attack: number
  decay: number
  sustain: number
  release: number
  /** Low-pass filter cutoff in Hz. Lower is darker. */
  cutoff: number
  resonance: number
  /** How many octaves the filter opens when a note starts (the "pluck" or "wah"). */
  filterEnv: number
  filterDecay: number
  /** 0–1 amounts for the effect rack. */
  drive: number
  /** 0-1 acid ladder amount (fx rack); absent = off. */
  acid?: number
  /** Speaker-cabinet low-pass in Hz (amp character); absent = engine default by drive. */
  cabinet?: number
  /** 0-1 pick attack: brighter, shorter filter snap at note start. */
  pick?: number
  chorus: number
  delay: number
  reverb: number
  /** Seconds to slide between notes (0 = no slide). */
  glide: number
  /** Output level in decibels. */
  volume: number
  /** A recorded instrument (song/instruments.ts id) that plays instead of the oscillators. */
  sample?: string
  /** For a sampler sound (`mine:` id): the MIDI note it was recorded at. */
  sampleRoot?: number
  /** Distortion flavour for the drive amount (default: distortion). */
  driveType?: DriveType
  /** 0 dark to 1 fizzy: the tone knob after the distortion. Default 0.75. */
  driveTone?: number
  /** 0–1 blend of distorted and clean signal (1 = all distorted). Default 1. */
  driveMix?: number
  /** 0–1 compressor amount: evens out the notes and makes the part sit forward. Default 0 (off). */
  compress?: number
  /** 0 dark (dub, tape echo) to 1 bright: the filter on the echoes. Default 0.6. */
  delayTone?: number
  /** Guitar amp: Hz cut before the distortion (tight high-gain), and a speaker-cabinet roll-off after it. */
  ampTight?: number
  cab?: boolean
}

export interface KitPatch {
  kickPitch: number
  kickDecay: number
  kickPunch: number
  snareTone: number
  snareDecay: number
  snareBrightness: number
  hatDecay: number
  drive: number
  room: number
  volume: number
  /** A bundled recorded kit (song/instruments.ts DRUM_SETS) for the voices it has. */
  set?: string
  /** One drum at a time ("deeper kick", "shorter hats"): works on recorded hits and synth drums. */
  voices?: Partial<Record<DrumVoice, VoiceShape>>
}

/** How one drum is shaped on top of the kit. */
export interface VoiceShape {
  /** Semitones, -12 to 12. */
  tune?: number
  /** Length multiplier, 0.3 to 3. */
  length?: number
  /** dB, -15 to 9. */
  level?: number
}

export interface GenreDefinition {
  id: string
  name: string
  tagline: string
  /** Primary genres are shown first and get the most tuning. */
  primary: boolean
  bpm: { min: number; max: number; default: number }
  /** 0 = straight, 0.5 = heavy shuffle. */
  swing: number
  key: { root: number; scale: ScaleName }
  /** One chord per bar, as scale degrees 1–7. */
  progression: number[]
  voicing: ChordVoicing
  drums: { main: DrumPatternText; alt: DrumPatternText; fill: DrumPatternText }
  /**
   * Bass line relative to the current chord, 16 characters.
   * `R` root (accent), `r` soft root, `3` third, `5` fifth, `7` seventh, `8` octave up, `-` hold, `.` rest.
   */
  bass: string
  /** Chord rhythm, 16 characters. `X` accent, `x` hit, `m` palm-muted chug, `-` hold, `.` rest. */
  chords: string
  sounds: { bass: SynthPatch; chords: SynthPatch; lead: SynthPatch; riff?: SynthPatch; kit: KitPatch }
  /** Optional rich arrangement data. Legacy genres are normalized at runtime. */
  variations?: GenreVariationLibrary
  tips: string[]
  /** Family this genre belongs to (e.g. 'metal' for the ten metal kinds). */
  family?: string
  /** Guitar tuning label + semitones below standard E (display + root already reflects it). */
  tuning?: { label: string; semitonesDown: number }
  /** Amp character label for the rhythm guitar. */
  amp?: string
  /** Bass doubles the rhythm-guitar riff rhythm instead of its own line. */
  bassDoublesRiff?: boolean
  /** Solo style the shred generator uses for this genre. */
  soloStyle?: 'shred' | 'melodic' | 'doom' | 'djent' | 'tremolo' | 'blues'
}
