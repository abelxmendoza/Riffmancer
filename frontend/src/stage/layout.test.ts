import { describe, expect, it } from 'vitest'
import { BASS_STRINGS, DRUM_PIECE, GUITAR_STRINGS, decay, fretNotes, fretPosition, isBlackKey, keyFor, stringOffset } from './layout'
import { publishStage, subscribeStage, stageWatched } from './bus'

describe('stage layout', () => {
  it('puts every drum sound on a piece of the kit', () => {
    expect(DRUM_PIECE.clap).toBe('snare')
    expect(DRUM_PIECE.openHat).toBe('hat')
    expect(DRUM_PIECE.tomLow).toBe('tomLow')
  })

  it('frets bass notes low on the neck', () => {
    expect(fretNotes([28], BASS_STRINGS)).toEqual([{ string: 0, fret: 0 }])
    expect(fretNotes([36], BASS_STRINGS)).toEqual([{ string: 1, fret: 3 }])
    // Too low for the bass: up an octave.
    expect(fretNotes([16], BASS_STRINGS)).toEqual([{ string: 0, fret: 0 }])
  })

  it('gives each chord note its own string', () => {
    // E power chord + octave: E2, B2, E3.
    const fretted = fretNotes([40, 47, 52], GUITAR_STRINGS)
    expect(new Set(fretted.map((note) => note.string)).size).toBe(3)
    expect(fretted.every((note) => note.fret >= 0 && note.fret <= 15)).toBe(true)
  })

  it('folds lead notes onto three octaves of keys', () => {
    expect(keyFor(48)).toBe(0)
    expect(keyFor(84)).toBe(24)
    expect(keyFor(36)).toBe(0)
    expect(isBlackKey(49)).toBe(true)
    expect(isBlackKey(48)).toBe(false)
  })

  it('rings out and stops', () => {
    expect(decay(0, 1)).toBe(1)
    expect(decay(2, 1)).toBeLessThan(0.01)
    expect(decay(-1, 1)).toBe(0)
    // Fretted part of the string doesn't move; the plucked part does.
    expect(stringOffset(0.1, 0.05, 1, 0.3, 40)).toBe(0)
    expect(Math.abs(stringOffset(0.65, 0.05, 1, 0.3, 40))).toBeGreaterThan(0)
    expect(fretPosition(0)).toBe(0)
    expect(fretPosition(12)).toBeLessThan(fretPosition(15))
    expect(fretPosition(1) - fretPosition(0)).toBeGreaterThan(fretPosition(15) - fretPosition(14))
  })
})

describe('stage bus', () => {
  it('delivers events and survives a broken listener', () => {
    const seen: string[] = []
    const off1 = subscribeStage(() => { throw new Error('boom') })
    const off2 = subscribeStage((event) => seen.push(event.kind))
    expect(stageWatched()).toBe(true)
    publishStage({ kind: 'hit', voice: 'kick', velocity: 1 })
    off1(); off2()
    expect(seen).toEqual(['hit'])
    expect(stageWatched()).toBe(false)
  })
})
