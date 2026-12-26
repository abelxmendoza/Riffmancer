import { suggestTuning } from '../riff/tab'
import { readDrums } from './drums'
import { findAttacks, lineUp } from './attacks'
import { checkOctaves, cleanBass, cleanChords, type PartInfo, type TimedNote } from './parts'
import { RATE } from './stems'
import type { SavedPart } from './store'

/** The lowest note that isn't a one-off, so a stray doesn't change the tuning. */
function usualLowest(notes: readonly TimedNote[]): number {
  const counts = new Map<number, number>()
  for (const note of notes) counts.set(note.midi, (counts.get(note.midi) ?? 0) + 1)
  return Math.min(...[...counts].filter(([, count]) => count >= Math.max(2, notes.length * 0.01)).map(([midi]) => midi), 127)
}

/** The tuning whose lowest string reaches the lowest note that's really used. */
export const lowTuning = (notes: readonly TimedNote[], kind: 'bass' | 'guitar') => suggestTuning({ notes: [{ midi: usualLowest(notes), step: 0, length: 1, velocity: 1 }], bpm: 120, root: 0, scale: 'minor', bars: 1 }, kind).id

/** Brings a part read by an older version up to date, from its sound. Undefined when there's nothing to do; a part changed by hand is left alone. */
export async function refresh(info: PartInfo, part: SavedPart, samples: Float32Array): Promise<SavedPart | undefined> {
  if (!part.notes?.length || part.edited) return undefined
  if (info.kind === 'bass') {
    if (part.octaves) return undefined
    const notes = checkOctaves(part.notes, samples, RATE)
    return { ...part, notes, octaves: true, tuning: lowTuning(notes, 'bass') }
  }
  if (part.struck || info.kind === 'drums') return undefined
  return { ...part, notes: lineUp(part.notes, await findAttacks(samples, RATE), samples, RATE), struck: true }
}

/** Reads one stem into a part to learn. */
export async function readPart(info: PartInfo, samples: Float32Array, onProgress?: (fraction: number) => void): Promise<SavedPart> {
  if (info.kind === 'drums') return { hits: readDrums(samples, RATE) }
  const { toModelRate, transcribeSamples } = await import('../riff/transcribe')
  const raw = await transcribeSamples(toModelRate([samples], RATE, Infinity), { onProgress })
  const timed = raw.map((note) => ({ start: note.start, end: note.start + note.duration, midi: note.midi, velocity: note.velocity }))
  const notes = info.kind === 'bass' ? checkOctaves(cleanBass(timed), samples, RATE) : lineUp(cleanChords(timed, info.kind === 'guitar' ? 6 : 8), await findAttacks(samples, RATE), samples, RATE)
  return { notes, ...(info.kind === 'bass' ? { octaves: true } : { struck: true }), ...(info.kind !== 'keys' && notes.length > 0 && { tuning: lowTuning(notes, info.kind) }) }
}
