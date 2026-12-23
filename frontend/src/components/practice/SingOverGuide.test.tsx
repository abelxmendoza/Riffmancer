import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { LyricLine, Project, SeparationJob } from '../../types'
import { saveLyrics } from '../../services/api'
import { SingOverGuide } from './SingOverGuide'

vi.mock('../../services/api', () => ({
  getLyrics: vi.fn(async () => null),
  stemAudioUrl: (id: string, stem: string) => `/api/projects/${id}/separation/stems/${stem}`,
  saveLyrics: vi.fn(async (id: string, lines: LyricLine[]) => ({ project_id: id, lines })),
}))

vi.mock('../../audio/decodeBlob', () => ({
  decodeAudioBlobToMono: vi.fn(async () => {
    const rate = 8000
    const samples = new Float32Array(rate * 10)
    for (const [start, end] of [[1, 3], [5, 7]]) {
      for (let i = start * rate; i < end * rate; i++) samples[i] = 0.5 * Math.sin(i / 5)
    }
    return { samples, sampleRate: rate }
  }),
}))

const project: Project = {
  id: 'p1',
  title: 'Test song',
  original_filename: 'test.wav',
  stored_filename: 'test.wav',
  content_type: 'audio/wav',
  sha256: 'abc',
  created_at: '2026-12-23T00:00:00Z',
  audio: { duration_seconds: 10, format_name: 'wav', codec_name: 'pcm', sample_rate: 44100, channels: 2, bit_rate: null, size_bytes: 1024 },
}

const job = (status: SeparationJob['status']) => ({ id: 'j', status, stage: 'Separating', progress: 0.4, stems: {} }) as unknown as SeparationJob

const handlers = () => ({
  onImport: vi.fn(),
  onSplit: vi.fn(),
  onMuteVocals: vi.fn(),
  onHearLyrics: vi.fn(),
  onLyricsSaved: vi.fn(),
  onRecord: vi.fn(),
})

describe('SingOverGuide', () => {
  beforeEach(() => window.localStorage.clear())
  afterEach(cleanup)

  it('starts at importing the song, with a link to Suno', () => {
    const h = handlers()
    render(<SingOverGuide separationJob={null} {...h} />)
    expect(screen.getByRole('link', { name: /Make a song in Suno/ })).toHaveAttribute('href', 'https://suno.com/create')
    expect(screen.getByText('Bring the song in').closest('li')).toHaveAttribute('data-state', 'now')
    const input = screen.getByLabelText(/Import the song/) as HTMLInputElement
    fireEvent.change(input, { target: { files: [new File(['x'], 'suno.mp3', { type: 'audio/mpeg' })] } })
    expect(h.onImport).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: /Record my vocal/ })).toBeDisabled()
  })

  it('splits by itself once a song is in, then mutes the singer when it is split', async () => {
    const h = handlers()
    const { rerender } = render(<SingOverGuide project={project} separationJob={undefined} {...h} />)
    await act(async () => {})
    expect(h.onSplit).not.toHaveBeenCalled() // still checking with the server
    rerender(<SingOverGuide project={project} separationJob={null} {...h} />)
    await waitFor(() => expect(h.onSplit).toHaveBeenCalledTimes(1))
    rerender(<SingOverGuide project={project} separationJob={job('running')} {...h} />)
    expect(screen.getByText(/Separating · 40%/)).toBeInTheDocument()
    rerender(<SingOverGuide project={project} separationJob={job('completed')} {...h} />)
    await waitFor(() => expect(h.onMuteVocals).toHaveBeenCalledTimes(1))
    expect(h.onSplit).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: /Record my vocal/ }))
    expect(h.onRecord).toHaveBeenCalled()
  })

  it('waits for a tap when "Do the steps for me" is off', async () => {
    const h = handlers()
    render(<SingOverGuide project={project} separationJob={null} {...h} />)
    await waitFor(() => expect(h.onSplit).toHaveBeenCalledTimes(1))
    cleanup()
    const h2 = handlers()
    window.localStorage.setItem('riffmancer.singOver.auto', 'no')
    render(<SingOverGuide project={project} separationJob={null} {...h2} />)
    await act(async () => {})
    expect(h2.onSplit).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Split it' }))
    expect(h2.onSplit).toHaveBeenCalledTimes(1)
  })

  it('lines pasted lyrics up with the singing and saves them', async () => {
    const h = handlers()
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, blob: async () => new Blob(['wav']) })))
    render(<SingOverGuide project={project} separationJob={job('completed')} {...h} />)
    fireEvent.click(screen.getByRole('button', { name: 'Paste the words' }))
    fireEvent.change(screen.getByLabelText(/Paste the lyrics/), { target: { value: '[Verse]\nFirst line\nSecond line' } })
    fireEvent.click(screen.getByRole('button', { name: /Line up 2 lines/ }))
    await waitFor(() => expect(h.onLyricsSaved).toHaveBeenCalled())
    expect(fetch).toHaveBeenCalledWith('/api/projects/p1/separation/stems/vocals')
    const lines = vi.mocked(saveLyrics).mock.calls[0][1]
    expect(lines.map((line) => line.text)).toEqual(['First line', 'Second line'])
    expect(lines[0].start_seconds).toBeCloseTo(1, 1)
    expect(lines[1].start_seconds).toBeCloseTo(5, 1)
    expect(screen.getByText(/2 lines ready/)).toBeInTheDocument()
    vi.unstubAllGlobals()
  })
})
