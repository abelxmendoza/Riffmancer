import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { dispatchBeat } from '../../assistant/bus'
import { BeatMaker } from './BeatMaker'

describe('BeatMaker', () => {
  beforeEach(() => window.localStorage.clear())
  afterEach(cleanup)

  it('shows the genres and switches presets without starting audio', () => {
    render(<BeatMaker />)
    expect(screen.getByRole('button', { name: /Post Punk/ })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: /Reggaeton/ }))
    expect(screen.getByRole('button', { name: /Reggaeton/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('slider', { name: 'Tempo' })).toHaveValue('95')
  })

  it('tells the player when the browser has no Web MIDI', async () => {
    render(<BeatMaker />)
    expect(await screen.findByText(/no Web MIDI/)).toBeInTheDocument()
  })

  it('edits the drum grid', () => {
    render(<BeatMaker />)
    const cell = screen.getByRole('button', { name: 'Clap step 1' })
    fireEvent.click(cell)
    expect(screen.getByRole('button', { name: 'Clap step 1 on' })).toBeInTheDocument()
  })

  it('switches between keyboard, guitar, and bass fretboards with tunings and power chords', () => {
    render(<BeatMaker />)

    // Switch to Guitar fretboard
    fireEvent.click(screen.getByRole('button', { name: 'Guitar' }))
    expect(screen.getByRole('group', { name: /Guitar fretboard/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'String E fret 0 (E2)' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Strum Em/ })).toBeInTheDocument()

    // Switch to Drop D tuning
    fireEvent.change(screen.getByLabelText('Fretboard tuning'), { target: { value: 'guitar-drop-d' } })
    expect(screen.getByRole('button', { name: 'String D fret 0 (D2)' })).toBeInTheDocument()

    // Switch to Power Chords mode
    fireEvent.click(screen.getByRole('button', { name: 'Power Chords' }))
    expect(screen.getByRole('button', { name: 'String D fret 0 (D2) power chord' })).toBeInTheDocument()

    // Switch to Bass fretboard via Fret command bus
    act(() => {
      dispatchBeat({ type: 'instrument', view: 'bass', tuning: 'bass-5-string', playMode: 'notes' })
    })
    expect(screen.getByRole('group', { name: /Bass fretboard \(5-String/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'String B fret 0 (B0)' })).toBeInTheDocument()
  })
})
