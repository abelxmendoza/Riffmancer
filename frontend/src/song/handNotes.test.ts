import { describe, expect, it } from 'vitest'
import { respondSong } from '../assistant/songBrain'
import { applyEdit, EditError } from './edit'
import { generateSong } from './generate'
import { noteAt, placeNote, playedNotes } from './handNotes'
import { SongConductor } from './player'
import { sectionStarts, STEPS_PER_BAR, type SongSpec } from './spec'
import { SONG_TOOLS } from './tools'

const song = generateSong('post-punk', { seed: 5 })
const withBass = (s: SongSpec, index: number) => ({ ...s, sections: s.sections.map((section, i) => (i === index ? { ...section, parts: { ...section.parts, bass: true } } : section)) })

/** Bass notes the player plays in one section. */
function heard(s: SongSpec, index: number, part: 'bass' | 'lead' = 'bass') {
  const conductor = new SongConductor(() => s)
  conductor.startAt(index)
  const out: { step: number; midi: number }[] = []
  for (let step = 0; step < s.sections[index].bars * STEPS_PER_BAR; step++) {
    for (const event of conductor.tick().events) if (event.part === part && 'notes' in event) event.notes.forEach((midi) => out.push({ step, midi }))
  }
  return out
}

describe('writing a part by hand', () => {
  const base = withBass(song, 1)

  it('starts from exactly what the part plays now', () => {
    const notes = playedNotes(base, 1, 'bass')
    expect(notes.length).toBeGreaterThan(0)
    expect(notes.map(({ step, midi }) => ({ step, midi }))).toEqual(heard(base, 1))
  })

  it('plays hand-written notes instead of the pattern, in that section only', () => {
    const notes = [{ step: 0, length: 4, midi: 40, velocity: 0.9 }, { step: 6, length: 2, midi: 43, velocity: 0.7 }]
    const { song: changed, summary } = applyEdit(base, { type: 'set_notes', section: 2, part: 'bass', notes })
    expect(summary).toMatch(/note by note/)
    expect(heard(changed, 1)).toEqual([{ step: 0, midi: 40 }, { step: 6, midi: 43 }])
    expect(heard(changed, 0)).toEqual(heard(base, 0))
  })

  it('moves a part up an octave, writing it out first', () => {
    const { song: changed, summary } = applyEdit(base, { type: 'shift_notes', section: 2, part: 'bass', semitones: 12 })
    expect(summary).toMatch(/up an octave/)
    expect(heard(changed, 1)).toEqual(heard(base, 1).map((note) => ({ ...note, midi: note.midi + 12 })))
  })

  it('goes back to the written part', () => {
    const written = applyEdit(base, { type: 'set_notes', section: 2, part: 'bass', notes: [{ step: 0, length: 1, midi: 40, velocity: 1 }] }).song
    const back = applyEdit(written, { type: 'clear_notes', section: 2, part: 'bass' }).song
    expect(back.sections[1].notes).toBeUndefined()
    expect(heard(back, 1)).toEqual(heard(base, 1))
  })

  it('trims notes when the section gets shorter, and refuses notes outside it', () => {
    const notes = [{ step: 0, length: 2, midi: 40, velocity: 1 }, { step: 30, length: 4, midi: 45, velocity: 1 }]
    const long = applyEdit(base, { type: 'set_bars', section: 2, bars: 4 }).song
    const written = applyEdit(long, { type: 'set_notes', section: 2, part: 'bass', notes }).song
    const short = applyEdit(written, { type: 'set_bars', section: 2, bars: 1 }).song
    expect(short.sections[1].notes?.bass).toEqual([{ step: 0, length: 2, midi: 40, velocity: 1 }])
    expect(() => applyEdit(short, { type: 'set_notes', section: 2, part: 'bass', notes })).toThrow(EditError)
  })

  it('a new bass line replaces the hand-written one', () => {
    const written = applyEdit(base, { type: 'set_notes', section: 2, part: 'bass', notes: [{ step: 0, length: 1, midi: 40, velocity: 1 }] }).song
    expect(applyEdit(written, { type: 'regenerate', what: 'bass', section: 2 }).song.sections[1].notes).toBeUndefined()
  })

  it('places one note per step', () => {
    const notes = placeNote([{ step: 0, length: 2, midi: 40, velocity: 1 }], { step: 0, length: 1, midi: 45, velocity: 1 })
    expect(notes).toEqual([{ step: 0, length: 1, midi: 45, velocity: 1 }])
    expect(noteAt([{ step: 2, length: 4, midi: 40, velocity: 1 }], 4, 40)?.step).toBe(2)
  })

  it('gives Fret the same tools and words', () => {
    expect(SONG_TOOLS.map((tool) => tool.name)).toEqual(expect.arrayContaining(['set_notes', 'shift_notes', 'clear_notes']))
    expect(respondSong('move the bass in the chorus up an octave', song).edits).toContainEqual({ type: 'shift_notes', part: 'bass', semitones: 12, kind: 'chorus' })
    expect(respondSong('take the melody down 2 semitones', song).edits).toContainEqual(expect.objectContaining({ type: 'shift_notes', part: 'lead', semitones: -2 }))
    expect(respondSong('put the written bass back', song).edits).toContainEqual(expect.objectContaining({ type: 'clear_notes', part: 'bass' }))
    expect(sectionStarts(song).length).toBe(song.sections.length)
  })
})
