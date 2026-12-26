import { describe, expect, it } from 'vitest'
import { findAttacks, lineUp } from './attacks'
import { chordName, findChords } from './chords'
import type { TimedNote } from './parts'

const RATE = 44100
/** Plucked chords with a few overtones: [when, MIDI notes]. */
function strum(chords: [number, number[]][], seconds: number): Float32Array {
  const out = new Float32Array(seconds * RATE)
  chords.forEach(([time, notes], index) => {
    const until = chords[index + 1]?.[0] ?? seconds
    for (const midi of notes) for (let part = 1; part <= 4; part++) {
      const turn = (2 * Math.PI * 440 * 2 ** ((midi - 69) / 12) * part) / RATE
      for (let i = 0; i < (until - time) * RATE; i++) out[Math.round(time * RATE) + i] += (0.08 / part) * Math.exp((-3 * i) / RATE) * Math.sin(turn * i)
    }
  })
  return out
}
const note = (start: number, midi: number, end = start + 0.4): TimedNote => ({ start, end, midi, velocity: 0.7 })

describe('lining notes up with what was struck', () => {
  const sound = strum([[0.5, [50, 57, 62]], [1.5, [50, 57, 62]], [2.5, [48, 55, 60]]], 4)

  it('finds each strum once', async () => {
    const attacks = await findAttacks(sound, RATE)
    expect(attacks).toHaveLength(3)
    attacks.forEach((time, index) => expect(Math.abs(time - (0.5 + index))).toBeLessThan(0.04))
    expect(await findAttacks(new Float32Array(RATE), RATE)).toEqual([])
  })

  it('writes one chord for one strum, and strikes ringing notes again', async () => {
    const attacks = await findAttacks(sound, RATE)
    // As the note finder hears it: a spread chord, a note starting again by itself, and one long note over two strums.
    const lined = lineUp([note(0.47, 50, 2.4), note(0.52, 57), note(0.7, 62), note(1.0, 57), note(1.53, 57), note(1.5, 62), note(2.5, 48), note(2.56, 55)], attacks, sound, RATE)
    const starts = [...new Set(lined.map((item) => item.start))]
    expect(starts).toEqual(attacks)
    expect(starts.map((start) => lined.filter((item) => item.start === start).map((item) => item.midi))).toEqual([[50, 57, 62], [50, 57, 62], [48, 55]])
  })
})

it('names the chords, on the beats they change', () => {
  const beats = Array.from({ length: 16 }, (_, beat) => beat * 0.5)
  const sound = strum([[0, [38, 57, 62, 65]], [2, [46, 58, 62, 65]], [4, [41, 57, 60, 65]], [6, [48, 55, 60, 64]]], 8)
  const chords = findChords(sound, RATE, beats, 0)
  expect(chords.map(chordName)).toEqual(['Dm', 'B♭', 'F', 'C'])
  expect(chords.map((chord) => chord.start)).toEqual([0, 2, 4, 6])
  expect(findChords(new Float32Array(RATE * 8), RATE, beats, 0)).toEqual([])
})
