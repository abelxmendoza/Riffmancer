import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { VocalGuidePanel } from './VocalGuidePanel'

describe('VocalGuidePanel', () => {
  afterEach(cleanup)

  it('renders editable melody notes, maps lyric words, and shifts individual note pitches', () => {
    render(<VocalGuidePanel root={9} scale="minor" bpm={120} />)

    expect(screen.getByText(/Sound out a vocal melody in A Minor/i)).toBeInTheDocument()
    const lyricInput = screen.getByLabelText('Guide lyric words')
    fireEvent.change(lyricInput, { target: { value: 'hello midnight city' } })
    expect(screen.getByText('hello')).toBeInTheDocument()
    expect(screen.getByText('midnight')).toBeInTheDocument()

    // Shift first note up 1 semitone
    const raiseButtons = screen.getAllByRole('button', { name: /Raise .* one semitone/ })
    const initialLabel = raiseButtons[0].getAttribute('aria-label')
    fireEvent.click(raiseButtons[0])
    const updatedButtons = screen.getAllByRole('button', { name: /Raise .* one semitone/ })
    expect(updatedButtons[0].getAttribute('aria-label')).not.toBe(initialLabel)
  })
})
