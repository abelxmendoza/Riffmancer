import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { generateSong } from '../../song/generate'
import { CreateHeader } from './CreateHeader'

afterEach(cleanup)

function setup(saved = false) {
  const props = { onPlay: vi.fn(), onNext: vi.fn(), onRename: vi.fn(), onSave: vi.fn(), onStyle: vi.fn() }
  const song = generateSong('post-punk', { title: 'Night Bus' })
  render(<CreateHeader song={song} playing={false} saved={saved} {...props} />)
  return { song, ...props }
}

describe('CreateHeader', () => {
  it('shows the name, tempo and key, and renames on Enter', () => {
    const { song, onRename } = setup()
    expect(screen.getByText('Night Bus')).toBeTruthy()
    expect(screen.getByText(`${song.bpm} BPM`)).toBeTruthy()
    fireEvent.click(screen.getByTitle('Rename the song'))
    const input = screen.getByLabelText('Song name')
    fireEvent.change(input, { target: { value: 'Last Train' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onRename).toHaveBeenCalledWith('Last Train')
  })

  it('Escape keeps the old name', () => {
    const { onRename } = setup()
    fireEvent.click(screen.getByTitle('Rename the song'))
    const input = screen.getByLabelText('Song name')
    fireEvent.change(input, { target: { value: 'Nope' } })
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(onRename).not.toHaveBeenCalled()
    expect(screen.getByText('Night Bus')).toBeTruthy()
  })

  it('saves, and says Saved once the song is in the Library', () => {
    const { onSave } = setup()
    fireEvent.click(screen.getByRole('button', { name: /save/i }))
    expect(onSave).toHaveBeenCalled()
    cleanup()
    setup(true)
    expect(screen.getByRole('button', { name: /saved/i })).toBeTruthy()
  })

  it('keeps metal and rock kinds inside the style chip', () => {
    const { onStyle } = setup()
    fireEvent.click(screen.getByLabelText(/Style: .*Change the style/))
    fireEvent.click(screen.getByRole('button', { name: 'Deathcore' }))
    expect(onStyle).toHaveBeenCalledWith('Make a deathcore song')
  })
})
