import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { generateSong } from '../../song/generate'
import { publishStage } from '../../stage/bus'
import { BandView } from './BandView'

const song = generateSong('post-punk', { seed: 3 })
const shred = { ...song, sounds: { ...song.sounds, lead: { ...song.sounds.lead, sample: 'distortion_guitar' } } }

describe('Follow along', () => {
  beforeEach(() => window.localStorage.clear())
  afterEach(cleanup)

  it('shows the bass line on a bass neck as it plays', () => {
    render(<BandView song={song} />)
    expect(screen.getByRole('tab', { name: /Bass/ })).toHaveAttribute('aria-selected', 'true')
    act(() => publishStage({ kind: 'on', part: 'bass', notes: [33], velocity: 1, seconds: 1 }))
    expect(screen.getByRole('img', { name: /Bass: A \(string 4, fret 5\)|Bass: A \(string 3, open\)/ })).toBeInTheDocument()
  })

  it('shows a guitar solo on a guitar neck, not on keys', () => {
    render(<BandView song={shred} />)
    fireEvent.click(screen.getByRole('tab', { name: /Lead guitar/ }))
    act(() => publishStage({ kind: 'on', part: 'lead', notes: [69], velocity: 1, seconds: 1 }))
    expect(screen.getByRole('img', { name: /^Lead guitar: A/ })).toBeInTheDocument()
    expect(window.localStorage.getItem('riffmancer.bandView.part')).toBe('lead')
  })

  it('uses a keys strip for a synth part and ignores other parts', () => {
    const synth = { ...song, sounds: { ...song.sounds, lead: { ...song.sounds.lead, sample: undefined, cab: undefined, ampTight: undefined, name: 'Saw lead' } } }
    render(<BandView song={synth} />)
    fireEvent.click(screen.getByRole('tab', { name: /Lead synth/ }))
    act(() => publishStage({ kind: 'on', part: 'bass', notes: [33], velocity: 1, seconds: 1 }))
    expect(screen.getByRole('img', { name: /Lead synth keys/ })).toBeInTheDocument()
    act(() => publishStage({ kind: 'on', part: 'lead', notes: [72, 76], velocity: 1, seconds: 1 }))
    expect(screen.getByRole('img', { name: 'Lead synth: C5, E5' })).toBeInTheDocument()
  })
})
