import { suggestTuning } from '../riff/tab'
import type { TimedNote } from './parts'

/** The lowest note that isn't a one-off, so a stray doesn't change the tuning. */
function usualLowest(notes: readonly TimedNote[]): number {
  const counts = new Map<number, number>()
  for (const note of notes) counts.set(note.midi, (counts.get(note.midi) ?? 0) + 1)
  return Math.min(...[...counts].filter(([, count]) => count >= Math.max(2, notes.length * 0.01)).map(([midi]) => midi), 127)
}

/** The tuning whose lowest string reaches the lowest note that's really used. */
export const lowTuning = (notes: readonly TimedNote[], kind: 'bass' | 'guitar') => suggestTuning({ notes: [{ midi: usualLowest(notes), step: 0, length: 1, velocity: 1 }], bpm: 120, root: 0, scale: 'minor', bars: 1 }, kind).id
