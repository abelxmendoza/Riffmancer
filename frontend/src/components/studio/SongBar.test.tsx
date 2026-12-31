import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SongBar, volumeLabel } from './SongBar'

const sections = [{ name: 'Verse', time: 0, end: 60 }, { name: 'Chorus', time: 60, end: 120 }]

afterEach(cleanup)

describe('SongBar', () => {
  it('jumps to a part when its name is clicked', () => {
    const onSeek = vi.fn()
    render(<SongBar getPosition={() => 0} duration={120} sections={sections} shape={[0.2, 0.8]} onSeek={onSeek} volume={0} onVolume={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: /Chorus/ }))
    expect(onSeek).toHaveBeenCalledWith(60)
  })

  it('moves through the song with the keys', () => {
    const onSeek = vi.fn()
    render(<SongBar getPosition={() => 10} duration={120} sections={sections} shape={[]} onSeek={onSeek} volume={0} onVolume={() => {}} />)
    fireEvent.keyDown(screen.getByRole('slider', { name: 'Song position' }), { key: 'End' })
    expect(onSeek).toHaveBeenCalledWith(120)
  })

  it('changes and mutes the song volume', () => {
    const onVolume = vi.fn()
    render(<SongBar getPosition={() => 0} duration={120} sections={sections} shape={[]} onSeek={() => {}} volume={-6} onVolume={onVolume} />)
    fireEvent.change(screen.getByRole('slider', { name: 'Song volume' }), { target: { value: '-12' } })
    expect(onVolume).toHaveBeenCalledWith(-12)
    fireEvent.click(screen.getByRole('button', { name: 'Mute the song' }))
    expect(onVolume).toHaveBeenCalledWith(-60)
  })

  it('shows volume as a percent', () => {
    expect(volumeLabel(0)).toBe('100%')
    expect(volumeLabel(-6)).toBe('50%')
    expect(volumeLabel(-60)).toBe('Off')
  })
})
