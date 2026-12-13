import { describe, expect, it } from 'vitest'
import { respondSong } from '../assistant/songBrain'
import { applyEdit, EditError } from '../song/edit'
import { generateSong } from '../song/generate'
import { SongConductor } from '../song/player'
import { isSongSpec, type SongRiff } from '../song/spec'
import { RIFF_LAB, respondRiff } from './riffBrain'

const types = (text: string, hasRiff = true) => respondRiff(text, hasRiff).commands.map((command) => command.type)

describe('Fret in the Riff Lab', () => {
  it('understands what people ask for', () => {
    expect(types('record my guitar', false)).toEqual(['record'])
    expect(types('clean it up')).toEqual(['clean'])
    expect(types('fix the timing')).toEqual(['clean'])
    expect(respondRiff('make it heavier', true).commands[0]).toEqual({ type: 'better', genre: 'metal' })
    expect(respondRiff('make it better for punk', true).commands[0]).toEqual({ type: 'better', genre: 'punk' })
    expect(types('give me some variations')).toEqual(['variations'])
    expect(respondRiff('what should I play after this?', true).commands[0]).toEqual({ type: 'next', kind: undefined })
    expect(respondRiff('write me a chorus', true).commands[0]).toEqual({ type: 'next', kind: 'chorus' })
    expect(respondRiff('give me a breakdown', true).commands[0]).toEqual({ type: 'next', kind: 'breakdown' })
    expect(respondRiff('tab it in drop d', true).commands[0]).toEqual({ type: 'tuning', id: 'drop-d' })
    expect(respondRiff('play it on piano', true).commands[0]).toEqual({ type: 'instrument', id: 'acoustic_grand_piano' })
    expect(respondRiff('up a whole step', true).commands[0]).toEqual({ type: 'transpose', semitones: 2 })
    expect(respondRiff('down a half step', true).commands[0]).toEqual({ type: 'transpose', semitones: -1 })
    expect(respondRiff('140 bpm', true).commands[0]).toEqual({ type: 'tempo', bpm: 140 })
    expect(respondRiff('half time', true).commands[0]).toEqual({ type: 'regrid', factor: 0.5 })
    expect(respondRiff('build a metal song around it', true).commands[0]).toEqual({ type: 'song', genre: 'metal' })
    expect(types('download the midi')).toEqual(['midi'])
    expect(types('just the bass line')).toEqual(['line'])
    expect(types('undo')).toEqual(['undo'])
    expect(respondRiff('clean it up', false).commands).toEqual([])
  })

  it('sends riff requests from anywhere to the Riff Lab', () => {
    for (const text of ['record my guitar riff', 'clean up my riff', 'turn this song into tabs', 'tabs for this song', 'transcribe it', 'what should I play after this riff', 'open the riff lab']) {
      expect(RIFF_LAB.test(text)).toBe(true)
    }
    for (const text of ['make a metal song', 'record vocals over this', 'make something like a song I love', 'new riff']) {
      expect(RIFF_LAB.test(text)).toBe(false)
    }
    expect(respondSong('clean up my guitar riff', undefined).riffLab).toBe(true)
  })
})

const riff: SongRiff = { part: 'lead', steps: 32, notes: [{ step: 0, length: 2, midi: 40, velocity: 0.9 }, { step: 0, length: 2, midi: 47, velocity: 0.9 }, { step: 4, length: 2, midi: 43, velocity: 0.8 }, { step: 20, length: 4, midi: 45, velocity: 0.8 }] }

describe('a song built around a riff', () => {
  it('loops the riff in place of the written part, over chords that follow it', () => {
    const base = generateSong('metal', { seed: 4, bpm: 140, root: 4, scale: 'minor' })
    const { song, summary } = applyEdit(base, { type: 'set_riff', riff, progression: [1, 6], instrument: 'distortion_guitar' })
    expect(summary).toMatch(/riff/)
    expect(isSongSpec(song)).toBe(true)
    expect(song.sounds.lead.sample).toBe('distortion_guitar')
    expect(song.sections.every((section) => section.progression.join() === '1,6')).toBe(true)
    const conductor = new SongConductor(() => song)
    const verse = song.sections.findIndex((section) => section.kind !== 'break' && section.kind !== 'breakdown')
    conductor.startAt(verse)
    const leads = Array.from({ length: 64 }, () => conductor.tick()).map((tick) => tick.events.filter((event) => event.part === 'lead'))
    expect(leads[0]).toEqual([{ part: 'lead', notes: [40, 47], steps: 2, velocity: expect.any(Number) }])
    expect(leads[4][0]).toMatchObject({ notes: [43] })
    expect(leads[20][0]).toMatchObject({ notes: [45], steps: 4 })
    // Loops every 2 bars.
    expect(leads[32][0]).toMatchObject({ notes: [40, 47] })
    expect(leads.filter((events) => events.length).length).toBe(6)
  })

  it('takes the riff out again, and refuses broken riffs', () => {
    const base = generateSong('punk', { seed: 1 })
    const withRiff = applyEdit(base, { type: 'set_riff', riff: { ...riff, part: 'bass' } }).song
    expect(applyEdit(withRiff, { type: 'set_riff' }).song.riff).toBeUndefined()
    expect(() => applyEdit(base, { type: 'set_riff' })).toThrow(EditError)
    expect(() => applyEdit(base, { type: 'set_riff', riff: { ...riff, steps: 20 } })).toThrow(EditError)
    expect(() => applyEdit(base, { type: 'set_riff', riff: { ...riff, notes: [{ step: 40, length: 1, midi: 40, velocity: 1 }] } })).toThrow(EditError)
    expect(respondSong('take my riff out', withRiff).edits).toEqual([{ type: 'set_riff' }])
  })
})
