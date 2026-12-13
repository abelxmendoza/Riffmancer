import { SCALES, snapToScale, type ScaleName } from './theory'

/**
 * Turns transcribed notes (Basic Pitch output via Stem Lab) into Beat Maker
 * material: a 16-step bass pattern in the genre pattern language
 * (R/r root, 3/5/7 chord tones, 8 octave, - hold, . rest) plus an estimated
 * root and progression. Everything here is an estimate from an estimate —
 * transcription is not ground truth, and the UI says so.
 */

export interface TranscribedNote {
  start_seconds: number
  end_seconds: number
  pitch_midi: number
  amplitude: number
}

export interface BassImport {
  /** 16-character bass pattern for one bar. */
  pattern: string
  /** Estimated root pitch class 0–11. */
  root: number
  scale: ScaleName
  /** Estimated chord degrees per bar (1–7), up to 4 bars. */
  progression: number[]
  /** Bar the pattern came from, and how many notes landed in it. */
  barIndex: number
  notesUsed: number
  /** Share of total note weight on the estimated root pitch class, 0–1. Low = shaky guess. */
  rootShare: number
}

const STEPS = 16

function noteWeight(note: TranscribedNote): number {
  return Math.max(0.05, note.end_seconds - note.start_seconds) * (0.3 + note.amplitude)
}

/** Most-weighted pitch class, biased to low notes (bass roots sit low). */
export function estimateRoot(notes: TranscribedNote[]): { root: number; share: number } {
  const weights = new Array<number>(12).fill(0)
  let total = 0
  for (const note of notes) {
    const weight = noteWeight(note) * (note.pitch_midi < 48 ? 1.5 : 1)
    weights[((note.pitch_midi % 12) + 12) % 12] += weight
    total += weight
  }
  if (total === 0) return { root: 9, share: 0 }
  let root = 0
  for (let pc = 1; pc < 12; pc += 1) if (weights[pc] > weights[root]) root = pc
  return { root, share: weights[root] / total }
}

/** Scale degree (1–7) of a pitch class in the scale, snapping out-of-scale notes. */
export function degreeOf(pitchMidi: number, root: number, scale: ScaleName): number {
  const snapped = snapToScale(pitchMidi, root, scale)
  const interval = ((snapped - root) % 12 + 12) % 12
  const index = (SCALES[scale] as readonly number[]).indexOf(interval)
  return index >= 0 ? index + 1 : 1
}

/** Bass pattern symbol for a note against the bar's chord root (degree 1 frame). */
function symbolFor(pitchMidi: number, root: number, scale: ScaleName, amplitude: number): string {
  const interval = ((pitchMidi - root) % 12 + 12) % 12
  const octave = pitchMidi - root >= 12 || interval === 0 && pitchMidi > 50
  if (interval === 0) return octave && pitchMidi > 50 ? '8' : amplitude < 0.45 ? 'r' : 'R'
  const degree = degreeOf(pitchMidi, root, scale)
  if (degree === 3) return '3'
  if (degree === 5) return '5'
  if (degree === 7) return '7'
  // 2/4/6 are passing tones in this pattern language; land on the nearest chord tone.
  return degree <= 2 ? 'R' : degree <= 4 ? '3' : degree <= 6 ? '5' : '7'
}

export function notesToBassImport(notes: TranscribedNote[], bpm: number, scale: ScaleName = 'minor'): BassImport | undefined {
  const usable = notes.filter((note) => note.end_seconds > note.start_seconds)
  if (usable.length === 0 || bpm <= 0) return undefined
  const { root, share } = estimateRoot(usable)
  const beat = 60 / bpm
  const barSeconds = beat * 4
  const stepSeconds = barSeconds / STEPS

  // Densest bar wins: the pattern should come from where the part actually plays.
  const barCounts = new Map<number, number>()
  for (const note of usable) {
    const bar = Math.floor(note.start_seconds / barSeconds)
    barCounts.set(bar, (barCounts.get(bar) ?? 0) + 1)
  }
  let barIndex = 0
  let best = -1
  for (const [bar, count] of barCounts) if (count > best) { best = count; barIndex = bar }

  const cells = new Array<string>(STEPS).fill('.')
  let notesUsed = 0
  const barStart = barIndex * barSeconds
  const inBar = usable
    .filter((note) => note.start_seconds >= barStart && note.start_seconds < barStart + barSeconds)
    .sort((a, b) => a.start_seconds - b.start_seconds)
  for (const note of inBar) {
    const step = Math.min(STEPS - 1, Math.max(0, Math.round((note.start_seconds - barStart) / stepSeconds)))
    if (cells[step] !== '.' && cells[step] !== '-') continue
    cells[step] = symbolFor(note.pitch_midi, root, scale, note.amplitude)
    notesUsed += 1
    const endStep = Math.min(STEPS - 1, Math.floor((note.end_seconds - barStart) / stepSeconds))
    for (let hold = step + 1; hold <= endStep; hold += 1) {
      if (cells[hold] === '.') cells[hold] = '-'
    }
  }

  // Progression: most-weighted pitch class per bar for up to 4 bars from the pattern bar.
  const progression: number[] = []
  for (let offset = 0; offset < 4; offset += 1) {
    const start = (barIndex + offset) * barSeconds
    const barNotes = usable.filter((note) => note.start_seconds >= start && note.start_seconds < start + barSeconds)
    if (barNotes.length === 0) break
    progression.push(degreeOf(estimateRoot(barNotes).root + 36, root, scale))
  }

  return {
    pattern: cells.join(''),
    root,
    scale,
    progression: progression.length ? progression : [1],
    barIndex,
    notesUsed,
    rootShare: share,
  }
}

const PENDING_KEY = 'riffmancer.beatmaker.pendingBassImport'

export interface PendingBassImport extends BassImport {
  bpm: number
  sourceTitle: string
  stem: string
}

/** Stem Lab leaves an import here; Beat Maker picks it up on open (pendingGenre pattern). */
export function stashPendingBassImport(pending: PendingBassImport, storage: Pick<Storage, 'setItem'> | undefined = safeStorage()) {
  try {
    storage?.setItem(PENDING_KEY, JSON.stringify(pending))
  } catch {
    // Storage blocked: the import just won't survive navigation.
  }
}

export function takePendingBassImport(storage: Pick<Storage, 'getItem' | 'removeItem'> | undefined = safeStorage()): PendingBassImport | undefined {
  try {
    const raw = storage?.getItem(PENDING_KEY)
    if (!raw) return undefined
    storage?.removeItem(PENDING_KEY)
    const parsed = JSON.parse(raw) as Partial<PendingBassImport>
    if (typeof parsed.pattern !== 'string' || parsed.pattern.length !== STEPS) return undefined
    if (typeof parsed.root !== 'number' || typeof parsed.bpm !== 'number') return undefined
    return parsed as PendingBassImport
  } catch {
    return undefined
  }
}

function safeStorage(): Storage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage
  } catch {
    return undefined
  }
}
