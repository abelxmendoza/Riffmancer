import type { RiffNote } from '../riff/notes'
import type { Fingering, Tuning } from '../riff/tab'
import type { Difficulty } from './bassPart'

/**
 * Keeps a bass line playable on a real neck. Easy and Medium fold notes up or down an octave so the
 * line stays near the hand (same note names, smaller leaps), and every level reports the quick,
 * wide shifts that are hard to hit in time. Pure.
 */

/** Largest leap, in semitones, a level keeps between one note and the next. */
const MAX_LEAP: Record<Difficulty, number> = { easy: 7, medium: 9, full: Infinity }
/** Largest hand move, in frets, a level allows between notes. */
export const MAX_SHIFT: Record<Difficulty, number> = { easy: 5, medium: 7, full: Infinity }

function inRange(midi: number, tuning: Tuning) {
  return midi >= tuning.strings[0] && midi <= tuning.strings[tuning.strings.length - 1] + tuning.frets
}

/** Folds each note by octaves toward the one before it when the leap is bigger than the level allows. */
export function foldLeaps(notes: RiffNote[], tuning: Tuning, difficulty: Difficulty): { notes: RiffNote[]; folded: number } {
  const limit = MAX_LEAP[difficulty]
  if (!Number.isFinite(limit)) return { notes, folded: 0 }
  let folded = 0
  let previous: number | undefined
  const out = notes.map((note) => {
    let midi = note.midi
    if (previous !== undefined && Math.abs(midi - previous) > limit) {
      const options = [midi - 24, midi - 12, midi, midi + 12, midi + 24].filter((option) => inRange(option, tuning))
      const best = options.reduce((a, b) => (Math.abs(b - previous!) < Math.abs(a - previous!) ? b : a), midi)
      if (best !== midi) { folded += 1; midi = best }
    }
    previous = midi
    return midi === note.midi ? note : { ...note, midi }
  })
  return { notes: out, folded }
}

export interface HardSpot {
  /** Step of the note you shift to. */
  step: number
  /** Frets the hand moves. */
  frets: number
}

/** Hand moves wider than a level allows. At Full, only the quick ones (an 8th note or less) count. */
export function hardSpots(positions: Fingering[], difficulty: Difficulty): HardSpot[] {
  const limit = Number.isFinite(MAX_SHIFT[difficulty]) ? MAX_SHIFT[difficulty] : 5
  const spots: HardSpot[] = []
  let last: Fingering | undefined
  for (const place of positions) {
    // An open string frees the hand to move while it rings.
    if (place.fret === 0) { last = undefined; continue }
    if (last) {
      const frets = Math.abs(place.fret - last.fret)
      const quick = place.step - last.step <= 2
      if (frets > limit && (difficulty !== 'full' || quick)) spots.push({ step: place.step, frets })
    }
    last = place
  }
  return spots
}
