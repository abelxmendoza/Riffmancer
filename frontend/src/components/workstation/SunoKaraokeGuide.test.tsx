import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Project, SeparationJob } from '../../types'
import { SunoKaraokeGuide } from './SunoKaraokeGuide'

const project = { id: 'p1', title: 'AI Song' } as Project
const completed = { status: 'completed', stage: 'Four stems are ready' } as SeparationJob

describe('SunoKaraokeGuide', () => {
  afterEach(cleanup)
  it('shows an honest Suno handoff and starts local separation after import', () => {
    const onPrepare = vi.fn()
    render(<SunoKaraokeGuide project={project} separationJob={null} onImport={vi.fn()} onPrepare={onPrepare} onMuteVocals={vi.fn()} onExtractLyrics={vi.fn()} onRecord={vi.fn()} />)
    expect(screen.getByRole('link', { name: /Create a song in Suno/i })).toHaveAttribute('href', 'https://suno.com/create')
    expect(screen.getByText(/Suno is an external service/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Isolate the original vocal/i }))
    expect(onPrepare).toHaveBeenCalledOnce()
  })

  it('turns completed stems into a vocal-muted karaoke setup and recording action', () => {
    const onMuteVocals = vi.fn()
    const onExtractLyrics = vi.fn()
    const onRecord = vi.fn()
    render(<SunoKaraokeGuide project={project} separationJob={completed} onImport={vi.fn()} onPrepare={vi.fn()} onMuteVocals={onMuteVocals} onExtractLyrics={onExtractLyrics} onRecord={onRecord} />)
    fireEvent.click(screen.getByRole('button', { name: /Set up karaoke/i }))
    expect(onMuteVocals).toHaveBeenCalledOnce()
    expect(onExtractLyrics).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: /Record my vocal/i }))
    expect(onRecord).toHaveBeenCalledOnce()
  })
})
