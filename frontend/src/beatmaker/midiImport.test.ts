import { describe, expect, it } from 'vitest'
import { degreeOf, estimateRoot, notesToBassImport, stashPendingBassImport, takePendingBassImport, type TranscribedNote } from './midiImport'

const note = (start: number, end: number, pitch: number, amplitude = 0.9): TranscribedNote =>
  ({ start_seconds: start, end_seconds: end, pitch_midi: pitch, amplitude })

describe('root estimation', () => {
  it('finds the dominant low pitch class', () => {
    const notes = [note(0, 0.5, 33), note(0.5, 1, 33), note(1, 1.5, 36), note(1.5, 2, 33)]
    const { root, share } = estimateRoot(notes)
    expect(root).toBe(9) // A
    expect(share).toBeGreaterThan(0.5)
  })

  it('maps pitch classes to scale degrees', () => {
    expect(degreeOf(33, 9, 'minor')).toBe(1) // A
    expect(degreeOf(36, 9, 'minor')).toBe(3) // C
    expect(degreeOf(40, 9, 'minor')).toBe(5) // E
    expect(degreeOf(43, 9, 'minor')).toBe(7) // G
  })
})

describe('notes to bass pattern', () => {
  it('quantizes the densest bar into the pattern language', () => {
    // 120 BPM: bar = 2s, step = 0.125s. Bar 1 (2s–4s) is the busy one, in A minor.
    const notes = [
      note(0, 0.4, 33),
      note(2.0, 2.24, 33),          // step 0: R with a hold
      note(2.5, 2.74, 33),          // step 4: R
      note(3.0, 3.24, 36),          // step 8: 3 (C)
      note(3.5, 3.74, 40),          // step 12: 5 (E)
      note(3.75, 3.99, 45, 0.3),    // step 14: octave A, quiet
    ]
    const result = notesToBassImport(notes, 120)!
    expect(result.root).toBe(9)
    expect(result.barIndex).toBe(1)
    expect(result.pattern).toHaveLength(16)
    expect(result.pattern[0]).toBe('R')
    expect(result.pattern[1]).toBe('-')
    expect(result.pattern[4]).toBe('R')
    expect(result.pattern[8]).toBe('3')
    expect(result.pattern[12]).toBe('5')
    expect(result.notesUsed).toBe(5)
    expect(result.progression[0]).toBe(1)
  })

  it('returns undefined for empty input', () => {
    expect(notesToBassImport([], 120)).toBeUndefined()
    expect(notesToBassImport([note(0, 0, 33)], 120)).toBeUndefined()
  })
})

describe('pending import handoff', () => {
  it('stashes and takes exactly once', () => {
    const store = new Map<string, string>()
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value) },
      removeItem: (key: string) => { store.delete(key) },
    }
    const pending = {
      pattern: 'R---R---3---5---', root: 9, scale: 'minor' as const, progression: [1],
      barIndex: 1, notesUsed: 4, rootShare: 0.6, bpm: 128, sourceTitle: 'Song', stem: 'bass',
    }
    stashPendingBassImport(pending, storage)
    expect(takePendingBassImport(storage)?.pattern).toBe('R---R---3---5---')
    expect(takePendingBassImport(storage)).toBeUndefined()
  })
})
