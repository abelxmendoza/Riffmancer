import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { Landing } from './Landing'

describe('Landing', () => {
  afterEach(cleanup)

  it('leads with the Suno vocal-replacement workflow and honest local boundaries', () => {
    render(<Landing />)
    expect(screen.getByRole('heading', { level: 1, name: /Make the song yours/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Replace the vocals in a song/i })).toHaveAttribute('href', '#/practice')
    expect(screen.getByRole('link', { name: /Create in Suno/i })).toHaveAttribute('href', 'https://suno.com/create')
    expect(screen.getByText(/Suno stays external/i)).toBeInTheDocument()
    expect(screen.getByText(/Your audio stays on this device/i)).toBeInTheDocument()
  })

  it('presents the simplified create, practice, and mix paths', () => {
    render(<Landing />)
    expect(screen.getByRole('heading', { name: 'Replace the singer' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Build a backing band' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Practice and record' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Open the workstation/i })).toHaveAttribute('href', '#/create')
  })
})
