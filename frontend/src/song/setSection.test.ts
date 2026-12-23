import { describe, expect, it } from 'vitest'
import { applyEdit, EditError } from './edit'
import { generateSong } from './generate'
import { SONG_TOOLS } from './tools'

const song = generateSong('post-punk', { seed: 5 })

describe('set_section', () => {
  it('changes what a section is without touching its notes', () => {
    const { song: changed } = applyEdit(song, { type: 'set_section', section: 1, to: 'bridge' })
    expect(changed.sections[0].kind).toBe('bridge')
    expect(changed.sections[0].drums).toEqual(song.sections[0].drums)
    expect(changed.sections[1]).toBe(song.sections[1])
  })

  it('sets the energy exactly and keeps it between 1 and 3', () => {
    expect(applyEdit(song, { type: 'set_section', section: 2, level: 3 }).song.sections[1].energy).toBe(3)
    expect(applyEdit(song, { type: 'set_section', section: 2, level: 9 }).song.sections[1].energy).toBe(3)
  })

  it('needs something to change and a real kind', () => {
    expect(() => applyEdit(song, { type: 'set_section', section: 1 })).toThrow(EditError)
    expect(() => applyEdit(song, { type: 'set_section', section: 1, to: 'banana' as never })).toThrow(EditError)
  })

  it('is a Fret tool too', () => {
    expect(SONG_TOOLS.map((tool) => tool.name)).toContain('set_section')
  })
})
