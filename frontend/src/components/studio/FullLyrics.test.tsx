import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { FullLyrics } from './FullLyrics'

afterEach(cleanup)
describe('FullLyrics', () => {
  it('shows the complete text and preserves line breaks without playback', () => {
    const { container } = render(<FullLyrics text={'[Verse]\nFirst line\n\n[Chorus]\nLast line'} />)
    expect(screen.getByRole('region', { name: 'Full lyrics' })).toBeTruthy()
    expect(container.querySelector('.whitespace-pre-wrap')?.textContent).toBe('[Verse]\nFirst line\n\n[Chorus]\nLast line')
  })
  it('explains when the song has no words', () => {
    render(<FullLyrics text="  " />)
    expect(screen.getByText('No lyrics have been added to this song yet.')).toBeTruthy()
  })
})
