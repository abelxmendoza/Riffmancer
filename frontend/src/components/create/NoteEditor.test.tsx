import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { generateSong } from '../../song/generate'
import { playedNotes } from '../../song/handNotes'
import type { SongSpec } from '../../song/spec'
import { NoteEditor } from './NoteEditor'

const base = generateSong('post-punk', { seed: 5 })
const song: SongSpec = { ...base, sections: base.sections.map((section, i) => (i === 1 ? { ...section, parts: { ...section.parts, bass: true } } : section)) }

function setup(s: SongSpec = song, part: 'bass' | 'lead' = 'bass') {
  const onEdit = vi.fn()
  render(<NoteEditor song={s} index={1} part={part} name="the verse" playStep={undefined} onEdit={onEdit} />)
  return onEdit
}

describe('NoteEditor', () => {
  afterEach(cleanup)

  it('adds a note where you tap, keeping the notes already there', () => {
    const onEdit = setup()
    const before = playedNotes(song, 1, 'bass')
    const grid = screen.getByRole('grid')
    const empty = within(grid).getAllByRole('gridcell').find((cell) => cell.getAttribute('aria-selected') === 'false' && /step 4\b/.test(cell.getAttribute('aria-label') ?? ''))!
    fireEvent.click(empty)
    const [edit] = onEdit.mock.calls[0]
    expect(edit).toMatchObject({ type: 'set_notes', section: 2, part: 'bass' })
    expect(edit.notes.some((note: { step: number }) => note.step === 3)).toBe(true)
    expect(edit.notes.length).toBe(before.filter((note) => note.step !== 3).length + 1)
  })

  it('takes a note away when you tap it', () => {
    const written: SongSpec = { ...song, sections: song.sections.map((section, i) => (i === 1 ? { ...section, notes: { bass: [{ step: 0, length: 2, midi: 40, velocity: 0.9 }] } } : section)) }
    const onEdit = setup(written)
    fireEvent.click(screen.getByRole('gridcell', { name: 'E2, step 1 (note)' }))
    expect(onEdit.mock.calls[0][0]).toMatchObject({ type: 'set_notes', notes: [] })
    fireEvent.click(screen.getByRole('button', { name: /Back to the written bass/ }))
    expect(onEdit.mock.calls[1][0]).toEqual({ type: 'clear_notes', section: 2, part: 'bass' })
  })

  it('drops a note from the neck at the marker and shows it as tab', () => {
    const written: SongSpec = { ...song, sections: song.sections.map((section, i) => (i === 1 ? { ...section, notes: { bass: [{ step: 0, length: 2, midi: 45, velocity: 0.9 }] } } : section)) }
    const onEdit = setup(written)
    expect(screen.getByTestId('tab-bass').textContent).toMatch(/^G2-/)
    fireEvent.click(screen.getByRole('button', { name: 'Put the marker on step 9' }))
    const neck = screen.getByRole('group', { name: /neck/ })
    fireEvent.click(within(neck).getAllByRole('button', { name: /fret 3 / })[0])
    const notes = onEdit.mock.calls[0][0].notes
    expect(notes).toContainEqual(expect.objectContaining({ step: 8, length: 2 }))
    expect(notes).toHaveLength(2)
  })

  it('moves the part an octave like Fret does', () => {
    const onEdit = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Octave up' }))
    expect(onEdit.mock.calls[0][0]).toEqual({ type: 'shift_notes', section: 2, part: 'bass', semitones: 12 })
  })
})
