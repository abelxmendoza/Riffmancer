import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { generateSong } from '../../song/generate'
import { SongLanes } from './SongLanes'

const song = generateSong('post-punk', { seed: 5 })

function setup(section = 1) {
  const onEdit = vi.fn()
  const onSong = vi.fn()
  const onSection = vi.fn()
  const onAsk = vi.fn()
  render(<SongLanes song={song} section={section} playStep={undefined} onSection={onSection} onEdit={onEdit} onSong={onSong} onAudition={() => {}} onAsk={onAsk} />)
  return { onEdit, onSong, onSection, onAsk }
}

describe('the Parts lanes', () => {
  afterEach(cleanup)

  it('shows one lane per instrument with a mute dot, sound and volume', () => {
    setup()
    const lanes = screen.getByTestId('song-lanes').querySelectorAll('[data-lane]')
    expect([...lanes].map((lane) => lane.getAttribute('data-lane'))).toEqual(['chords', 'drums', 'bass', 'lead'])
    expect(screen.getByRole('slider', { name: 'Bass volume' })).toBeInTheDocument()
  })

  it('mutes a part in this section only', () => {
    const { onEdit } = setup()
    fireEvent.click(screen.getByRole('button', { name: /^Bass plays in/ }))
    expect(onEdit).toHaveBeenCalledWith({ type: 'parts', section: 2, part: 'bass', on: !song.sections[1].parts.bass }, expect.any(String))
  })

  it('changes a chord by name, one bar at a time', () => {
    const { onEdit } = setup()
    const strip = screen.getByRole('group', { name: /^Chords in/ })
    const first = within(strip).getByRole('combobox', { name: 'Bar 1 chord' })
    const options = within(first).getAllByRole('option').map((option) => option.textContent)
    expect(options.every((name) => /^[A-G]/.test(name ?? ''))).toBe(true)
    fireEvent.change(first, { target: { value: '6' } })
    const edit = onEdit.mock.calls[0][0]
    expect(edit.type).toBe('set_progression')
    expect(edit.progression[0]).toBe(6)
  })

  it('edits the section: kind, energy, bars and duplicate', () => {
    const { onEdit, onSection } = setup(0)
    fireEvent.change(screen.getByRole('combobox', { name: 'What this section is' }), { target: { value: 'chorus' } })
    expect(onEdit).toHaveBeenLastCalledWith({ type: 'set_section', section: 1, to: 'chorus' }, expect.any(String))
    fireEvent.click(screen.getByRole('button', { name: 'Energy 3 of 3' }))
    expect(onEdit).toHaveBeenLastCalledWith({ type: 'set_section', section: 1, level: 3 }, expect.any(String))
    fireEvent.click(screen.getByRole('button', { name: 'More bars' }))
    expect(onEdit).toHaveBeenLastCalledWith({ type: 'set_bars', section: 1, bars: song.sections[0].bars + 1 }, expect.any(String))
    fireEvent.click(screen.getByText('⧉ Duplicate'))
    expect(onEdit).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'add_section', copy: 1, position: 2 }), expect.any(String))
    expect(onSection).toHaveBeenLastCalledWith(1)
  })

  it('points Fret at the lane', () => {
    const { onAsk } = setup()
    fireEvent.click(within(screen.getByTestId('song-lanes').querySelector('[data-lane="bass"]') as HTMLElement).getByRole('button', { name: 'Ask Fret' }))
    expect(onAsk).toHaveBeenCalledWith(expect.stringMatching(/make the bass $/))
  })
})
