import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { Project, ProjectLyrics } from '../../types'
import { VocalPrompterPanel } from './VocalPrompterPanel'

const mockLyrics: ProjectLyrics = {
  schema_version: 1,
  project_id: 'proj-1',
  extracted_at: '2026-12-21T00:00:00Z',
  source_audio: 'vocals_stem',
  provider: 'faster-whisper',
  model: 'base',
  language: 'en',
  edited: false,
  lines: [
    {
      id: 'line-1',
      start_seconds: 4.0,
      end_seconds: 8.5,
      text: 'neon lights along the highway',
      confidence: 0.91,
      edited: false,
      words: [],
    },
  ],
}

vi.mock('../../services/api', () => ({
  getLyrics: vi.fn(async () => null),
  extractLyrics: vi.fn(async () => mockLyrics),
  saveLyrics: vi.fn(async (_id: string, lines: ProjectLyrics['lines']) => ({
    ...mockLyrics,
    edited: true,
    lines,
  })),
}))

const fakeProject: Project = {
  id: 'proj-1',
  title: 'Night Drive',
  original_filename: 'night_drive.wav',
  stored_filename: 'night_drive.wav',
  content_type: 'audio/wav',
  sha256: 'abc',
  created_at: '2026-12-21T00:00:00Z',
  audio: { duration_seconds: 30, format_name: 'wav', codec_name: 'pcm', sample_rate: 44100, channels: 2, bit_rate: null, size_bytes: 1024 },
}

describe('VocalPrompterPanel', () => {
  afterEach(cleanup)

  it('extracts lyrics locally, loops a phrase, and persists inline lyric edits', async () => {
    const onSeek = vi.fn()
    const onLoopPhrase = vi.fn()

    render(
      <VocalPrompterPanel
        project={fakeProject}
        currentTime={5.0}
        onSeek={onSeek}
        onLoopPhrase={onLoopPhrase}
      />,
    )

    const extractBtn = screen.getByRole('button', { name: 'Extract lyrics locally' })
    await vi.waitFor(() => expect(extractBtn).not.toBeDisabled())

    await act(async () => {
      fireEvent.click(extractBtn)
    })

    expect(await screen.findByText('neon lights along the highway')).toBeInTheDocument()
    expect(screen.getByText(/From isolated vocals stem/)).toBeInTheDocument()

    // Loop phrase sets Practice A/B loop to the line bounds
    fireEvent.click(screen.getByRole('button', { name: 'Loop phrase line-1' }))
    expect(onLoopPhrase).toHaveBeenCalledWith({ enabled: true, startSeconds: 4.0, endSeconds: 8.5 })
    expect(onSeek).toHaveBeenCalledWith(4.0)

    // Edit line inline and save
    fireEvent.click(screen.getByRole('button', { name: 'Edit phrase line-1' }))
    const input = screen.getByLabelText('Edit lyric line')
    fireEvent.change(input, { target: { value: 'neon lights across the highway' } })
    await act(async () => {
      fireEvent.keyDown(input, { key: 'Enter' })
    })
    expect(await screen.findByText('neon lights across the highway')).toBeInTheDocument()
    expect(screen.getByText('Edited')).toBeInTheDocument()
  })
})
