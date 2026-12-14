import type { DrumVoice } from '../beatmaker/genres'

/**
 * Pure mapping from notes to the parts of the 3D instruments: which drum, which string and fret,
 * which key. Kept free of three.js so it can be tested.
 */

export type DrumPiece = 'kick' | 'snare' | 'hat' | 'tomHigh' | 'tomLow' | 'crash' | 'ride'

/** Each drum sound lands on the piece a drummer would hit for it. */
export const DRUM_PIECE: Record<DrumVoice, DrumPiece> = {
  kick: 'kick',
  snare: 'snare',
  clap: 'snare',
  rim: 'snare',
  closedHat: 'hat',
  openHat: 'hat',
  ride: 'ride',
  crash: 'crash',
  tomHigh: 'tomHigh',
  tomLow: 'tomLow',
}

export const BASS_STRINGS = [28, 33, 38, 43]
export const GUITAR_STRINGS = [40, 45, 50, 55, 59, 64]
export const FRETS = 15

export interface Fretted {
  /** String index, 0 = lowest. */
  string: number
  fret: number
}

/** Moves a note by octaves into what the strings can play. */
function intoRange(note: number, strings: number[], frets: number) {
  const low = strings[0]
  const high = strings[strings.length - 1] + frets
  let moved = note
  while (moved < low) moved += 12
  while (moved > high) moved -= 12
  return moved
}

/**
 * Frets notes on a neck: each note gets its own string, as low on the neck as it can, lowest
 * notes on the lowest strings. Notes that can't find a free string are left out.
 */
export function fretNotes(notes: number[], strings: number[], frets = FRETS): Fretted[] {
  const used = new Set<number>()
  const out: Fretted[] = []
  for (const note of [...notes].sort((a, b) => a - b)) {
    const midi = intoRange(note, strings, frets)
    let best: Fretted | undefined
    for (let string = 0; string < strings.length; string++) {
      if (used.has(string)) continue
      const fret = midi - strings[string]
      if (fret < 0 || fret > frets) continue
      // Prefer the lowest fret, but don't skip below a string a lower note already took.
      if (!best || fret < best.fret) best = { string, fret }
    }
    if (best) {
      used.add(best.string)
      out.push(best)
    }
  }
  return out.sort((a, b) => a.string - b.string)
}

/** Three octaves of keys, C3 to B5. */
export const KEY_LOW = 48
export const KEY_COUNT = 36
const BLACK = new Set([1, 3, 6, 8, 10])
export const isBlackKey = (midi: number) => BLACK.has(((midi % 12) + 12) % 12)

/** The key index for a note, folded into the keyboard by octaves. */
export function keyFor(note: number): number {
  let midi = note
  while (midi < KEY_LOW) midi += 12
  while (midi >= KEY_LOW + KEY_COUNT) midi -= 12
  return midi - KEY_LOW
}

/** How hard something is still moving `age` seconds after being hit (1 → 0). */
export function decay(age: number, velocity: number, ring = 0.35): number {
  if (age < 0) return 0
  return Math.max(0, velocity * Math.exp(-age / ring))
}

/**
 * How far a string at `x` (0..1 along its length) is out of rest, `age` seconds after being
 * plucked at `fret`. The plucked part between fret and bridge vibrates; higher frets move faster.
 */
export function stringOffset(x: number, age: number, velocity: number, fretX: number, pitch: number): number {
  if (x < fretX) return 0
  const span = 1 - fretX
  if (span <= 0) return 0
  const along = (x - fretX) / span
  const speed = 26 + pitch * 0.6
  return decay(age, velocity, 0.9) * Math.sin(Math.PI * along) * Math.sin(age * speed)
}

/** Where fret `fret` sits along a neck of `frets` frets (0 = nut, 1 = bridge), like a real scale length. */
export function fretPosition(fret: number, frets = FRETS): number {
  // Real frets get closer together up the neck; scale so the last fret sits at 0.72 of the string.
  const at = (n: number) => 1 - 2 ** (-n / 12)
  return (at(fret) / at(frets)) * 0.72
}
