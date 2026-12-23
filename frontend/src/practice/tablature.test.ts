import { describe, expect, it } from 'vitest'
import type { TranscribedNote } from '../types'
import { encodeNotesToMidi } from './midiExport'
import { cycleNoteStringPosition, remapChartNotes, shiftChartNotePitch } from './tablature'

const sampleNotes: TranscribedNote[] = [
  { id: 'n-1', start_seconds: 0.0, end_seconds: 0.5, pitch_midi: 28, confidence: 0.9, edited: false, string_index: null, fret: null },
  { id: 'n-2', start_seconds: 0.5, end_seconds: 1.0, pitch_midi: 33, confidence: 0.85, edited: false, string_index: null, fret: null },
  { id: 'n-3', start_seconds: 1.0, end_seconds: 1.5, pitch_midi: 35, confidence: 0.88, edited: false, string_index: null, fret: null },
]

describe('tablature fretboard mapper and MIDI export', () => {
  it('maps bass notes ergonomically onto standard and drop-D tunings and cycles alternate strings', () => {
    const mapped = remapChartNotes(sampleNotes, 'bass-standard')
    expect(mapped[0]).toMatchObject({ string_index: 3, fret: 0 }) // E1 open
    expect(mapped[1]).toMatchObject({ string_index: 2, fret: 0 }) // A1 open
    expect(mapped[2]).toMatchObject({ string_index: 2, fret: 2 }) // B1 on A string fret 2

    // Cycle A1 (MIDI 33) -> switches between A string fret 0 and E string fret 5
    const alt = cycleNoteStringPosition(mapped[1], 'bass-standard')
    expect(alt).toMatchObject({ string_index: 3, fret: 5, edited: true })

    // Shift pitch +2 semitones and remap
    const shifted = shiftChartNotePitch(mapped[0], 2, 'bass-standard')
    expect(shifted.pitch_midi).toBe(30)
    expect(shifted.fret).toBe(2)
    expect(shifted.edited).toBe(true)

    // Drop D remaps E1 (MIDI 28) to D string fret 2
    const dropD = remapChartNotes(mapped, 'bass-drop-d', true)
    expect(dropD[0]).toMatchObject({ string_index: 3, fret: 2 })
  })

  it('encodes valid SMF Type 0 MIDI binary bytes with MThd and MTrk headers', () => {
    const bytes = encodeNotesToMidi(sampleNotes, { bpm: 120, channel: 1, trackName: 'Bass Line' })
    const header = String.fromCharCode(...bytes.slice(0, 4))
    expect(header).toBe('MThd')
    const asText = String.fromCharCode(...bytes)
    expect(asText).toContain('MTrk')
    expect(asText).toContain('Bass Line')
    expect(bytes.length).toBeGreaterThan(40)
  })
})
