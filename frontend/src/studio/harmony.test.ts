import { describe, expect, it } from 'vitest'
import { harmonyFor, melodyKey, stepInKey } from './harmony'
import type { VoiceNote } from './voiceNotes'

describe('harmony', () => {
  it('moves by thirds inside the key, major or minor as the key says', () => {
    // C major: C→E (major third), D→F (minor third), B→D across the octave.
    expect(stepInKey(60, 2, 0, 'major')).toBe(64)
    expect(stepInKey(62, 2, 0, 'major')).toBe(65)
    expect(stepInKey(71, 2, 0, 'major')).toBe(74)
    // Below: E→C, C→A under it.
    expect(stepInKey(64, -2, 0, 'major')).toBe(60)
    expect(stepInKey(60, -2, 0, 'major')).toBe(57)
    // D minor: D→F, A→C.
    expect(stepInKey(62, 2, 2, 'minor')).toBe(65)
    expect(stepInKey(69, 2, 2, 'minor')).toBe(72)
    // A passing D sharp in C major moves from D: a third above is F.
    expect(stepInKey(63, 2, 0, 'major')).toBe(65)
  })
  it('finds the key of a melody and keeps its rhythm', () => {
    const melody: VoiceNote[] = [[0, 1, 62], [1, 2, 65], [2, 3, 69], [3, 4, 67], [4, 6, 62], [6, 7, 64], [7, 8, 65], [8, 10, 62]]
    expect(melodyKey(melody).root).toBe(2)
    const harmony = harmonyFor(melody, 'third-above')
    expect(harmony.map(([start, end]) => [start, end])).toEqual(melody.map(([start, end]) => [start, end]))
    expect(harmony[0][2]).toBe(65)
  })
})
