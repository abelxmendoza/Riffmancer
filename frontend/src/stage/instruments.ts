import type { SongSpec } from '../song/spec'
import type { StagePart } from './bus'
import { getInstrument } from '../song/instruments.js'
import { getGuitarTuning } from '../song/guitar.js'
import { getBassModel } from '../song/bassRig.js'
import { getTuning } from '../riff/tab.js'
import { suggestBassTuning } from '../learn/bassPart.js'

/**
 * Which real instrument plays each part of a song, so the band view can show a bass line on a bass
 * neck, a guitar riff or solo on a guitar neck, and keys only when the part really is keys or a synth.
 * Pure data, no drawing.
 */
export type ViewInstrument = 'bass' | 'guitar' | 'keys'

const GUITARY = /guitar|shred|riff|chug|power chord|strum|amp|fuzz|grunge|djent|metal|punk/i

/** True when a chords or lead sound is a guitar (a recorded guitar, an amp, or a guitar-named patch). */
function soundsLikeGuitar(song: SongSpec, part: 'chords' | 'lead'): boolean {
  const patch = song.sounds[part]
  if (!patch) return false
  const sample = getInstrument(patch.sample)
  if (sample) return sample.group === 'Guitars'
  if (patch.cab || patch.ampTight) return true
  if (part === 'chords' && song.guitar) return true
  return GUITARY.test(patch.name)
}

export function partInstrument(song: SongSpec, part: StagePart): ViewInstrument {
  if (part === 'bass') return 'bass'
  return soundsLikeGuitar(song, part) ? 'guitar' : 'keys'
}

/** A friendly name for a part on its instrument: "Bass", "Rhythm guitar", "Lead guitar", "Keys", "Lead synth". */
export function partLabel(song: SongSpec, part: StagePart): string {
  const instrument = partInstrument(song, part)
  if (part === 'bass') return 'Bass'
  if (instrument === 'guitar') return part === 'chords' ? 'Rhythm guitar' : 'Lead guitar'
  const sample = getInstrument(song.sounds[part]?.sample)
  if (sample && sample.group === 'Keys') return part === 'chords' ? 'Keys' : 'Lead keys'
  return part === 'chords' ? 'Chords (synth)' : 'Lead synth'
}

/** Open strings, lowest first, for the bass that plays this song. */
export function bassStrings(song: SongSpec): number[] {
  if (song.bassRig && getBassModel(song.bassRig.model).strings === 5) return getTuning('bass-five').strings
  return getTuning(suggestBassTuning(song)).strings
}

export const guitarStrings = (song: SongSpec): number[] => getGuitarTuning(song.guitar?.tuning).strings

export interface Fretting {
  /** String index, 0 = lowest. */
  string: number
  fret: number
  midi: number
}

/** How many frets a hand covers without moving. */
export const HAND_SPAN = 4

function intoRange(note: number, strings: number[], frets: number) {
  const low = strings[0]
  const high = strings[strings.length - 1] + frets
  let moved = note
  while (moved < low) moved += 12
  while (moved > high) moved -= 12
  return moved
}

/** Frets notes with the hand at `position` (the lowest fret it covers). Open strings always count. */
function frettedAt(notes: number[], strings: number[], position: number, frets: number): Fretting[] {
  const used = new Set<number>()
  const out: Fretting[] = []
  for (const midi of notes) {
    let best: Fretting | undefined
    for (let string = 0; string < strings.length; string++) {
      if (used.has(string)) continue
      const fret = midi - strings[string]
      if (fret < 0 || fret > frets) continue
      if (fret !== 0 && (fret < position || fret > position + HAND_SPAN)) continue
      // Inside the hand: prefer frets over open strings, then the lower string for a fuller sound.
      const score = (fret === 0 ? 1 : 0)
      const bestScore = best ? (best.fret === 0 ? 1 : 0) : Infinity
      if (!best || score < bestScore) best = { string, fret, midi }
    }
    if (best) {
      used.add(best.string)
      out.push(best)
    }
  }
  return out
}

/**
 * Where to play notes on a neck so the hand moves as little as it can from where it was, the way a
 * player follows a line up and down the neck. Returns the frettings and the new hand position.
 */
export function followNotes(notes: number[], strings: number[], position: number, frets = 15): { frettings: Fretting[]; position: number } {
  const wanted = [...new Set(notes.map((note) => intoRange(note, strings, frets)))].sort((a, b) => a - b)
  if (!wanted.length) return { frettings: [], position }
  let best: { frettings: Fretting[]; position: number; cost: number } | undefined
  for (let at = 1; at <= frets - HAND_SPAN + 1; at++) {
    const frettings = frettedAt(wanted, strings, at, frets)
    // Dropped notes cost the most, then moving the hand, then playing high up the neck.
    const cost = (wanted.length - frettings.length) * 100 + Math.abs(at - position) * 3 + at * 0.2
    if (!best || cost < best.cost) best = { frettings, position: at, cost }
  }
  return { frettings: best!.frettings.sort((a, b) => a.string - b.string), position: best!.position }
}

/** Two octaves of keys. */
export const KEY_WINDOW = 24

/**
 * The lowest C of a two-octave keys strip that shows every note, moving from `low` only when it
 * has to, so the strip slides with the music instead of jumping around.
 */
export function keysWindow(notes: number[], low: number): number {
  if (!notes.length) return low
  const min = Math.min(...notes)
  const max = Math.max(...notes)
  if (min >= low && max < low + KEY_WINDOW) return low
  let start = Math.floor(min / 12) * 12
  if (max >= start + KEY_WINDOW) start = Math.floor((max - KEY_WINDOW + 12) / 12) * 12
  return Math.max(12, Math.min(96, start))
}
