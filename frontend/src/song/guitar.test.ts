import { describe, expect, it } from 'vitest'
import { applyEdit } from './edit'
import { generateSong } from './generate'
import { getGuitarTuning, onTheNeck, parseGuitarAsk, voiceGuitarChord } from './guitar'
import { SongConductor } from './player'
import { respondSong } from '../assistant/songBrain'
import { totalBars } from './spec'

describe('electric guitar', () => {
  it('voices power chords on the low string of the tuning', () => {
    // An E power chord from the generator sits at E3; in drop C the root goes down to the low E (40).
    expect(voiceGuitarChord([52, 59, 64], getGuitarTuning('standard'), true)).toEqual([40, 47, 52])
    // A C chord in drop C sits on the open low C.
    expect(voiceGuitarChord([48, 52, 55], getGuitarTuning('drop-c'), true)).toEqual([36, 43, 48])
    // Full chords stack root, fifth, octave, third, fifth.
    expect(voiceGuitarChord([57, 60, 64], getGuitarTuning('standard'), false)).toEqual([45, 52, 57, 60, 64])
    // Every note stays on the neck.
    const tuning = getGuitarTuning('drop-b')
    expect(voiceGuitarChord([47, 50, 54], tuning, false).every((note) => note >= tuning.strings[0])).toBe(true)
    expect(onTheNeck(30, getGuitarTuning('standard'))).toBe(42)
  })

  it('reads tunings and amps from plain words', () => {
    expect(parseGuitarAsk('tune the guitar to drop b')).toEqual({ tuning: 'drop-b', amp: undefined })
    expect(parseGuitarAsk('dadgad please')).toEqual({ tuning: 'dadgad', amp: undefined })
    expect(parseGuitarAsk('high gain amp on the guitars')).toEqual({ tuning: undefined, amp: 'high-gain' })
    expect(parseGuitarAsk('shoegaze wall of fuzz guitar')).toEqual({ tuning: undefined, amp: 'shoegaze' })
    expect(parseGuitarAsk('faster drums')).toBeUndefined()
  })

  it('puts the chords on a guitar in the tuning, and the song plays it lower', () => {
    const song = generateSong('metal', { seed: 5 })
    const { song: tuned, summary } = applyEdit(song, { type: 'guitar', tuning: 'drop-c', amp: 'high-gain' })
    expect(summary).toMatch(/drop C.*high gain/)
    expect(tuned.sounds.chords).toMatchObject({ sample: 'distortion_guitar', driveType: 'distortion', cab: true })
    expect(tuned.guitar).toEqual({ tuning: 'drop-c', amp: 'high-gain' })
    const lowest = (spec: typeof song) => {
      const conductor = new SongConductor(() => spec)
      let low = 999
      for (let step = 0; step < totalBars(spec) * 16; step++) for (const event of conductor.tick().events) if (event.part === 'chords') low = Math.min(low, ...event.notes)
      return low
    }
    expect(lowest(tuned)).toBeGreaterThanOrEqual(36)
    expect(lowest(tuned)).toBeLessThan(43)
    // Changing only the tuning keeps the amp.
    const { song: retuned } = applyEdit(tuned, { type: 'guitar', tuning: 'standard' })
    expect(retuned.guitar).toEqual({ tuning: 'standard', amp: 'high-gain' })
    expect(lowest(retuned)).toBeGreaterThanOrEqual(40)
    expect(() => applyEdit(song, { type: 'guitar', tuning: 'banjo' })).toThrow(/tuning/)
  })
})

describe('Fret and the guitar', () => {
  it('retunes the current song instead of starting a new one', () => {
    const song = generateSong('metal', { seed: 2 })
    const reply = respondSong('tune the guitar to drop c with a djent amp', song)
    expect(reply.edits).toEqual([{ type: 'guitar', tuning: 'drop-c', amp: 'djent' }])
  })
  it('sets the guitar up on a new song', () => {
    const reply = respondSong('make a metal song in drop b', undefined)
    expect(reply.edits?.map((edit) => edit.type)).toEqual(['new_song', 'guitar'])
  })
})
