import type { BassRig } from './bassRig'
import type { MixPart, SynthPart } from '../beatmaker/engine/types'
import type { SongMix } from '../mix/plan'
import { DRUM_VOICES, type DrumPatternText, type KitPatch, type SynthPatch } from '../beatmaker/genres/index.js'
import { SCALES, type ScaleName } from '../beatmaker/theory.js'
import type { SongSamples } from './samples'
import type { GuitarSetup } from './guitar'
import { RIFF_PATTERN } from './metalRiffs.js'

/**
 * A whole song as plain data. Fret writes and edits it, the player reads it, and it is saved
 * in the browser. No audio code here, so every rule can be unit-tested.
 */

export const SECTION_KINDS = ['intro', 'verse', 'build', 'chorus', 'drop', 'bridge', 'breakdown', 'break', 'solo', 'outro'] as const
export type SectionKind = (typeof SECTION_KINDS)[number]

export const SECTION_LABELS: Record<SectionKind, string> = {
  intro: 'Intro',
  verse: 'Verse',
  build: 'Build',
  chorus: 'Chorus',
  drop: 'Drop',
  bridge: 'Bridge',
  breakdown: 'Breakdown',
  break: 'Break',
  solo: 'Guitar Solo',
  outro: 'Outro',
}

export type Energy = 1 | 2 | 3

export interface SectionParts {
  drums: boolean
  bass: boolean
  chords: boolean
  lead: boolean
}

export const SONG_PARTS: (keyof SectionParts)[] = ['drums', 'bass', 'chords', 'lead']

export interface Section {
  id: string
  kind: SectionKind
  bars: number
  /** 1 = quiet, 2 = normal, 3 = full power. Scales how hard everything is played. */
  energy: Energy
  /** One chord per bar as scale degrees 1–7; repeats if the section is longer. */
  progression: number[]
  /** One 16-character line per drum (see DrumPatternText). */
  drums: DrumPatternText
  /** Bass rhythm relative to the chord (same notation as genres). */
  bass: string
  /** Chord rhythm (same notation as genres). */
  chords: string
  /**
   * Melody, a multiple of 16 characters that repeats. Digits 0–9 are steps up the scale from the
   * current chord's root (0 root, 2 third, 4 fifth, 7 octave), `-` holds, `.` rests.
   */
  lead: string
  parts: SectionParts
  /** Play the genre's drum fill on the last bar. */
  fill: boolean
  /** This section's own fill bar (song kit pattern D), used instead of the genre's fill. */
  fillDrums?: DrumPatternText
  /** Final-chorus lift: the written melody line plays an octave up. */
  lift?: boolean
  /** Lyrics for this section, one sung line per line of text. */
  lyrics?: string
  /**
   * A guitar riff (song/metalRiffs.ts notation) played on the chords part instead of chord hits:
   * palm-muted chugs, single notes and power chords on the low string. The bass doubles it.
   */
  riff?: string
  /**
   * Notes written by hand (or by Fret) for this section, in place of the written part. Steps count
   * 16ths from the section's first beat; the notes do not follow chord changes.
   */
  notes?: Partial<Record<LinePart, HandNote[]>>
  /** Chords written out in full, for a song whose harmony moves inside a bar. They replace the progression's. */
  chordNotes?: ChordHit[]
}

/** One note written by hand: where it starts in the section (16ths), how long, which key, how hard. */
export interface HandNote { step: number; length: number; midi: number; velocity: number }
/** One written chord: where it starts in the section (16ths), how long, every key, how hard. */
export interface ChordHit { step: number; length: number; notes: number[]; velocity: number }
/** How the words are really sung, in beats from the top of the song: [beat, beats, MIDI pitch, word, line]. */
export interface SungPart { lines: { text: string; beat: number; end: number }[]; notes: [number, number, number, string, number][] }
export const MAX_HAND_NOTES = 512

export function handNoteProblems(notes: HandNote[], bars: number): string[] {
  if (!Array.isArray(notes)) return ['notes must be a list']
  if (notes.length > MAX_HAND_NOTES) return [`a section holds at most ${MAX_HAND_NOTES} notes per part`]
  const steps = bars * STEPS_PER_BAR
  const bad = notes.some((note) => !note || !Number.isInteger(note.step) || note.step < 0 || note.step >= steps
    || !Number.isInteger(note.length) || note.length < 1 || note.length > steps
    || !Number.isInteger(note.midi) || note.midi < 12 || note.midi > 108
    || !(typeof note.velocity === 'number' && note.velocity > 0 && note.velocity <= 1))
  return bad ? [`notes must start inside the section's ${bars} bars, last 1–${steps} sixteenths, use MIDI 12–108 and velocity above 0 up to 1`] : []
}

/**
 * A part written as notes with their own length and loudness (the song kit's bass hook and
 * guitar answer). Degrees count scale steps up from the current chord's root (0 root, 2 third,
 * 4 fifth, 7 octave; negative goes below), so the line follows the chords.
 */
export interface LineNote { step: number; length: number; degree: number; velocity: number }
export interface PartLine {
  /** Loop length in 16th steps (whole bars). */
  steps: number
  notes: LineNote[]
  /** What it is, for the song card ("Bass hook"). */
  name?: string
}
export type LinePart = 'bass' | 'lead'

export const KIT_PATTERNS = ['A', 'B', 'C', 'D'] as const
export type KitPatternName = (typeof KIT_PATTERNS)[number]
export const KIT_PATTERN_USE: Record<KitPatternName, string> = { A: 'verse', B: 'chorus', C: 'breakdown', D: 'fill' }

/** How loose the song kit is, each 0–100. */
export interface KitDials { fills: number; octaves: number; rests: number; accents: number }
export const KIT_DIALS: (keyof KitDials)[] = ['fills', 'octaves', 'rests', 'accents']
export const DEFAULT_DIALS: KitDials = { fills: 40, octaves: 30, rests: 30, accents: 50 }

/** The song kit's settings, kept so any piece can be rewritten and the result brought back. */
export interface SongKit {
  seed: number
  dials: KitDials
  patterns: Record<KitPatternName, DrumPatternText>
}

/** A riff the person played (Riff Lab), looped in place of one part's written pattern. */
export interface SongRiff {
  part: 'lead' | 'bass'
  /** Loop length in 16th steps (a whole number of bars). */
  steps: number
  notes: { step: number; length: number; midi: number; velocity: number }[]
  name?: string
}

export const MAX_RIFF_STEPS = 128

export function lineProblems(line: PartLine): string[] {
  const problems: string[] = []
  if (!Number.isInteger(line.steps) || line.steps < STEPS_PER_BAR || line.steps > MAX_RIFF_STEPS || line.steps % STEPS_PER_BAR) problems.push(`a line is 1–${MAX_RIFF_STEPS / STEPS_PER_BAR} whole bars`)
  if (!Array.isArray(line.notes) || !line.notes.length || line.notes.length > 512) problems.push('a line needs notes')
  else if (line.notes.some((note) => !Number.isInteger(note.step) || note.step < 0 || note.step >= line.steps || !Number.isInteger(note.length) || note.length < 1 || note.length > line.steps || !Number.isInteger(note.degree) || note.degree < -14 || note.degree > 21 || !(note.velocity > 0 && note.velocity <= 1))) problems.push('line notes must sit on the grid, in range')
  return problems
}

export function riffProblems(riff: SongRiff): string[] {
  const problems: string[] = []
  if (riff.part !== 'lead' && riff.part !== 'bass') problems.push('a riff plays the lead or the bass')
  if (!Number.isInteger(riff.steps) || riff.steps < STEPS_PER_BAR || riff.steps > MAX_RIFF_STEPS || riff.steps % STEPS_PER_BAR) problems.push(`a riff is 1–${MAX_RIFF_STEPS / STEPS_PER_BAR} whole bars`)
  if (!Array.isArray(riff.notes) || !riff.notes.length || riff.notes.length > 1024) problems.push('a riff needs notes')
  else if (riff.notes.some((note) => !Number.isInteger(note.step) || note.step < 0 || note.step >= riff.steps || !Number.isInteger(note.length) || note.length < 1 || !Number.isInteger(note.midi) || note.midi < 12 || note.midi > 108 || !(note.velocity > 0 && note.velocity <= 1))) problems.push('riff notes must sit on the grid, in range')
  return problems
}

export interface SongStory {
  speaker: string
  listener: string
  /** What has changed (or broken) by the last chorus. */
  turn: string
}

export interface SongSpec {
  version: 1
  title: string
  genreId: string
  /** The style the person asked for ("Shoegaze"), when it is more specific than the genre engine. */
  style?: string
  bpm: number
  swing: number
  root: number
  scale: ScaleName
  sections: Section[]
  sounds: Record<SynthPart, SynthPatch>
  kit: KitPatch
  /** Real recorded drum hits (from Freesound) that replace synthesized drums. */
  samples?: SongSamples
  levels: Record<MixPart, number>
  /** The self-fixing mix: EQ per part and master gain (see mix/plan.ts). */
  mix?: SongMix
  /** Who is singing, to whom, and what changes by the end (the lyric story map). */
  story?: SongStory
  /** When the lyric sheet was finalized (ms since 1970). Final sheets are read-only until unlocked. */
  lyricsFinal?: number
  /** The person's own riff from the Riff Lab, played in place of the lead or bass pattern. */
  riff?: SongRiff
  /** Learn only, never saved: the bass line you're practising, from the top of the song, played in place of the bass. */
  practiceBass?: { step: number; length: number; midi: number; velocity: number }[]
  /** Parts written as notes (the song kit), played instead of the section patterns for that part. */
  lines?: Partial<Record<LinePart, PartLine>>
  /** Set when the song was written as a song kit. */
  songKit?: SongKit
  /** The electric guitar's tuning and amp (song/guitar.ts). Chords on a guitar are voiced for the tuning. */
  guitar?: GuitarSetup
  /** The bass and amp (song/bassRig.ts), when one was picked on the Instruments page or asked for. */
  bassRig?: BassRig
  /** How an acoustic guitar plays its chords: strummed (default) or fingerpicked. */
  guitarPlay?: 'strum' | 'fingers'
  /** The real singing of a song that came from a recording (sample/), shown in place of a written guide melody. */
  sung?: SungPart
  /** Seed for the next random choice, so "surprise me" is repeatable in tests. */
  seed: number
}

export const STEPS_PER_BAR = 16
export const MAX_SECTIONS = 16
export const MAX_BARS = 32

export function totalBars(song: SongSpec): number {
  return song.sections.reduce((sum, section) => sum + section.bars, 0)
}

/** Where each section starts, in bars from the top of the song. */
export function sectionStarts(song: SongSpec): number[] {
  const starts: number[] = []
  let bar = 0
  for (const section of song.sections) {
    starts.push(bar)
    bar += section.bars
  }
  return starts
}

/** Finds the section that contains a bar of the song. */
export function sectionAtBar(song: SongSpec, bar: number): { index: number; barInSection: number } {
  let start = 0
  for (let index = 0; index < song.sections.length; index += 1) {
    const { bars } = song.sections[index]
    if (bar < start + bars) return { index, barInSection: bar - start }
    start += bars
  }
  return { index: Math.max(0, song.sections.length - 1), barInSection: 0 }
}

/** "Verse 2", "Chorus 3": the name a person would use for a section. */
export function sectionName(song: SongSpec, index: number): string {
  const section = song.sections[index]
  const sameKind = song.sections.filter((other) => other.kind === section.kind)
  if (sameKind.length === 1) return SECTION_LABELS[section.kind]
  const number = song.sections.slice(0, index + 1).filter((other) => other.kind === section.kind).length
  return `${SECTION_LABELS[section.kind]} ${number}`
}

export function formatDuration(song: SongSpec): string {
  const seconds = Math.round((totalBars(song) * 4 * 60) / song.bpm)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

const PATTERN = /^[RrR3578\-.]{16}$/
const CHORD_PATTERN = /^[Xxm\-.]{16}$/
const LEAD_PATTERN = /^([0-9\-.]{16}){1,4}$/
const DRUM_LINE = /^[Xxo.]{16}$/

/** Checks one section; returns a list of problems in plain words (empty when it is fine). */
export function sectionProblems(section: Section): string[] {
  const problems: string[] = []
  if (!SECTION_KINDS.includes(section.kind)) problems.push(`unknown section kind "${section.kind}"`)
  if (!Number.isInteger(section.bars) || section.bars < 1 || section.bars > MAX_BARS) problems.push(`bars must be 1–${MAX_BARS}`)
  if (![1, 2, 3].includes(section.energy)) problems.push('energy must be 1, 2 or 3')
  if (!section.progression.length || section.progression.some((degree) => !Number.isInteger(degree) || degree < 1 || degree > 7)) problems.push('progression must be scale degrees 1–7')
  if (!PATTERN.test(section.bass)) problems.push('bass must be 16 characters of R r 3 5 7 8 - .')
  if (!CHORD_PATTERN.test(section.chords)) problems.push('chords must be 16 characters of X x m - .')
  if (!LEAD_PATTERN.test(section.lead)) problems.push('lead must be 16, 32, 48 or 64 characters of 0-9 - .')
  if (section.riff !== undefined && !RIFF_PATTERN.test(section.riff)) problems.push('a riff is 16–64 characters of m M 0-9 a-c P-W p-w - .')
  for (const part of ['bass', 'lead'] as const) {
    const notes = section.notes?.[part]
    if (notes !== undefined) handNoteProblems(notes, section.bars).forEach((problem) => problems.push(`${part}: ${problem}`))
  }
  if (section.chordNotes !== undefined) {
    if (!Array.isArray(section.chordNotes)) problems.push('chordNotes must be a list')
    else if (section.chordNotes.some((hit) => !hit?.notes?.length || hit.notes.length > 8)) problems.push('a written chord has 1 to 8 keys')
    else handNoteProblems(section.chordNotes.map(({ notes, ...hit }) => ({ ...hit, midi: Math.min(...notes) })), section.bars).forEach((problem) => problems.push(`chords: ${problem}`))
  }
  for (const [voice, line] of Object.entries(section.drums)) {
    if (!DRUM_VOICES.includes(voice as never)) problems.push(`unknown drum "${voice}"`)
    else if (typeof line !== 'string' || !DRUM_LINE.test(line)) problems.push(`drum line for ${voice} must be 16 characters of X x o .`)
  }
  return problems
}

export function songProblems(song: SongSpec): string[] {
  const problems: string[] = []
  if (!song.sections.length) problems.push('a song needs at least one section')
  if (song.sections.length > MAX_SECTIONS) problems.push(`a song can have at most ${MAX_SECTIONS} sections`)
  if (!(song.scale in SCALES)) problems.push(`unknown scale "${song.scale}"`)
  if (song.bpm < 60 || song.bpm > 240) problems.push('tempo must be 60–240 BPM')
  if (!Number.isInteger(song.root) || song.root < 0 || song.root > 11) problems.push('key root must be 0–11')
  song.sections.forEach((section, index) => sectionProblems(section).forEach((problem) => problems.push(`section ${index + 1}: ${problem}`)))
  if (song.riff) riffProblems(song.riff).forEach((problem) => problems.push(problem))
  for (const [part, line] of Object.entries(song.lines ?? {})) lineProblems(line).forEach((problem) => problems.push(`${part} line: ${problem}`))
  return problems
}

export function isSongSpec(value: unknown): value is SongSpec {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Partial<SongSpec>
  if (candidate.version !== 1 || typeof candidate.genreId !== 'string' || !Array.isArray(candidate.sections)) return false
  if (!candidate.sounds?.bass || !candidate.sounds?.chords || !candidate.sounds?.lead || !candidate.kit || !candidate.levels) return false
  try {
    return songProblems(candidate as SongSpec).length === 0
  } catch {
    return false
  }
}
