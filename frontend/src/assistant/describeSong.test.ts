import { describe, expect, it } from 'vitest'
import { editedSection } from '../components/create/CreateScreen'
import { applyEdit, EditError } from '../song/edit'
import { generateSong } from '../song/generate'
import { songForModel, SONG_TOOLS } from '../song/tools'
import { describeSection, describeWholeSong } from './describeSong'
import { findTarget, respondSong } from './songBrain'

const song = generateSong('post-punk', { seed: 5 })
const verse = song.sections.findIndex((section) => section.kind === 'verse')

describe('Fret reads the song back', () => {
  it('describes a section with chord names, who plays and on what', () => {
    const text = describeSection(song, verse)
    expect(text).toMatch(/^Verse/)
    expect(text).toMatch(/Chords: [A-G]/)
    expect(text).toMatch(/Playing: /)
  })

  it('mentions hand-written notes and riffs', () => {
    const written = applyEdit(song, { type: 'set_notes', section: verse + 1, part: 'bass', notes: [{ step: 0, length: 4, midi: 40, velocity: 1 }] }).song
    expect(describeSection(written, verse)).toMatch(/bass is written by hand \(1 notes?\)/)
  })

  it('answers "what\'s in this section" from the section on screen, and the whole song otherwise', () => {
    expect(respondSong("what's in this section?", song, { focus: verse }).text).toBe(describeSection(song, verse))
    expect(respondSong("what's in the chorus", song).text).toMatch(/^Chorus/)
    expect(respondSong('walk me through the song', song).text).toBe(describeWholeSong(song))
    expect(respondSong("what's in the chorus", song).edits).toEqual([])
  })

  it('"this section" and "here" point at the open section', () => {
    expect(findTarget('make this section heavier', song, 2)).toEqual({ section: 3 })
    expect(findTarget('more drums in here', song, 0)).toEqual({ section: 1 })
    expect(findTarget('make this song heavier', song, 2)).toBeUndefined()
    expect(respondSong('mute the bass in this section', song, { focus: 1 }).edits).toContainEqual(expect.objectContaining({ type: 'parts', part: 'bass', on: false, section: 2 }))
  })
})

describe('Fret controls the rest', () => {
  it('sets and nudges the swing', () => {
    expect(applyEdit(song, { type: 'set_swing', swing: 0.3 }).song.swing).toBe(0.3)
    expect(applyEdit({ ...song, swing: 0.55 }, { type: 'set_swing', delta: 0.2 }).song.swing).toBe(0.6)
    expect(respondSong('swing it 30%', song).edits).toContainEqual({ type: 'set_swing', swing: 0.3 })
    expect(respondSong('make it straight', song).edits).toContainEqual({ type: 'set_swing', swing: 0 })
  })

  it('writes a guitar riff for a section and takes it away', () => {
    const riffed = applyEdit(song, { type: 'set_guitar_riff', section: 1, riff: 'mmm.P---mmm.R---' }).song
    expect(riffed.sections[0].riff).toBe('mmm.P---mmm.R---')
    expect(applyEdit(riffed, { type: 'set_guitar_riff', section: 1 }).song.sections[0].riff).toBeUndefined()
    expect(() => applyEdit(song, { type: 'set_guitar_riff', section: 1, riff: 'nope' })).toThrow(EditError)
    expect(SONG_TOOLS.map((tool) => tool.name)).toEqual(expect.arrayContaining(['set_guitar_riff', 'set_swing']))
  })

  it('shows the live AI chord names, instruments, hand notes and the open section', () => {
    const written = applyEdit(song, { type: 'set_notes', section: 2, part: 'lead', notes: [{ step: 0, length: 2, midi: 64, velocity: 1 }] }).song
    const view = songForModel(written, { section: 1, playing: true })!
    expect(view.focus).toEqual({ section: 2, kind: written.sections[1].kind, playing: true })
    expect(view.sections[1].chords).toMatch(/[A-G]/)
    expect(view.sections[1].handNotes).toEqual({ lead: [[0, 2, 64]] })
    expect(view.instruments.bass).toBe('Bass')
  })

  it('points the Parts lanes at the one section an answer changed', () => {
    expect(editedSection([{ type: 'set_bars', section: 3, bars: 4 }, { type: 'set_fill', section: 3, on: true }])).toBe(2)
    expect(editedSection([{ type: 'set_bars', section: 3, bars: 4 }, { type: 'set_fill', section: 2, on: true }])).toBeUndefined()
    expect(editedSection([{ type: 'remove_section', section: 3 }])).toBeUndefined()
    expect(editedSection([{ type: 'set_tempo', bpm: 120 }])).toBeUndefined()
  })
})
