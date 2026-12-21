import { describe, expect, it } from 'vitest'
import {
  defaultTuningFor,
  getTuning,
  mapComputerKeyToFret,
  midiForFret,
  positionsForMidi,
  powerChordForFret,
  resolveFretMidi,
  scaleDegreeForMidi,
  tuningsFor,
} from './fretboard'

describe('fretboard logic', () => {
  it('computes accurate MIDI notes across guitar and bass tunings', () => {
    const guitar = getTuning('guitar-standard')
    expect(midiForFret(guitar, 5, 0)).toBe(40) // low E2
    expect(midiForFret(guitar, 5, 5)).toBe(45) // A2
    expect(midiForFret(guitar, 0, 12)).toBe(76) // high E5

    const bass = getTuning('bass-standard')
    expect(midiForFret(bass, 3, 0)).toBe(28) // low E1
    expect(midiForFret(bass, 0, 7)).toBe(50) // D3

    expect(defaultTuningFor('guitar')).toBe('guitar-standard')
    expect(defaultTuningFor('bass')).toBe('bass-standard')
    expect(tuningsFor('guitar').length).toBe(3)
    expect(tuningsFor('bass').length).toBe(3)
  })

  it('finds all duplicate neck positions for a MIDI note', () => {
    const guitar = getTuning('guitar-standard')
    // A2 (45) = low E fret 5 and open A string (fret 0)
    expect(positionsForMidi(guitar, 45)).toEqual([
      { stringIndex: 4, fret: 0 },
      { stringIndex: 5, fret: 5 },
    ])
  })

  it('snaps out-of-scale frets when scaleLock is enabled', () => {
    const guitar = getTuning('guitar-standard')
    // E minor (root = 4): F (41) is outside E minor and snaps down to E (40).
    expect(resolveFretMidi(guitar, 5, 1, 4, 'minor', true)).toBe(40)
    expect(resolveFretMidi(guitar, 5, 1, 4, 'minor', false)).toBe(41)
  })

  it('builds standard and one-finger Drop D power chords with scale degrees', () => {
    const standard = getTuning('guitar-standard')
    // G5 on low E fret 3 -> E fret 3, A fret 5, D fret 5
    const g5 = powerChordForFret(standard, 5, 3, 4, 'minor', false)
    expect(g5.notes).toEqual([43, 50, 55])
    expect(g5.positions).toEqual([
      { stringIndex: 5, fret: 3 },
      { stringIndex: 4, fret: 5 },
      { stringIndex: 3, fret: 5 },
    ])
    expect(g5.degree).toBe(3) // G is degree III of E minor

    const dropD = getTuning('guitar-drop-d')
    // F5 on Drop D low string fret 3 -> 1-finger barre across fret 3 on D, A, D!
    const dropF5 = powerChordForFret(dropD, 5, 3, 2, 'minor', false)
    expect(dropF5.notes).toEqual([41, 48, 53])
    expect(dropF5.positions).toEqual([
      { stringIndex: 5, fret: 3 },
      { stringIndex: 4, fret: 3 },
      { stringIndex: 3, fret: 3 },
    ])

    const bass = getTuning('bass-standard')
    const bassE5 = powerChordForFret(bass, 3, 0, 4, 'minor', false)
    expect(bassE5.notes).toEqual([28, 35])
    expect(bassE5.positions).toEqual([
      { stringIndex: 3, fret: 0 },
      { stringIndex: 2, fret: 2 },
    ])
  })

  it('maps QWERTY rows to the 4 lowest strings with fret window offset', () => {
    const guitar = getTuning('guitar-standard')
    // Bottom row 'z' -> low E (index 5) fret 0; 'c' -> low E fret 2
    expect(mapComputerKeyToFret('z', guitar, 0)).toEqual({ stringIndex: 5, fret: 0 })
    expect(mapComputerKeyToFret('c', guitar, 0)).toEqual({ stringIndex: 5, fret: 2 })
    // Top row '1' -> G string (index 2) fret 0; shifted by +5 -> fret 5
    expect(mapComputerKeyToFret('1', guitar, 5)).toEqual({ stringIndex: 2, fret: 5 })

    const bass = getTuning('bass-standard')
    expect(mapComputerKeyToFret('z', bass, 0)).toEqual({ stringIndex: 3, fret: 0 })
    expect(mapComputerKeyToFret('1', bass, 0)).toEqual({ stringIndex: 0, fret: 0 })
    expect(scaleDegreeForMidi(40, 4, 'minor')).toBe(1)
  })
})
