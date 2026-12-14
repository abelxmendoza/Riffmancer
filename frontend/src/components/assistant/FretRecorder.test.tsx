import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { publishBeatStatus, registerBeatHandler, type BeatAction } from '../../assistant/bus'
import type { Project } from '../../types'

const apiMocks = vi.hoisted(() => ({
  uploadProject: vi.fn(),
  startSeparation: vi.fn(),
  getSeparation: vi.fn(),
}))

vi.mock('../../services/api', () => ({
  uploadProject: apiMocks.uploadProject,
  startSeparation: apiMocks.startSeparation,
  getSeparation: apiMocks.getSeparation,
}))

vi.mock('../../assistant/live', () => ({
  probeLive: vi.fn().mockResolvedValue(false),
  askLive: vi.fn(),
}))

import { addTake, resetTakesStore } from '../../takes/store'
import { ChatBar } from './ChatBar'

const sampleProject: Project = {
  id: 'proj-rec-1',
  title: 'post-punk-142-bpm-take-1',
  original_filename: 'post-punk-142-bpm-take-1.wav',
  stored_filename: 'post-punk-142-bpm-take-1.wav',
  content_type: 'audio/wav',
  sha256: 'deadbeef',
  created_at: '2026-12-13T20:00:00Z',
  audio: {
    duration_seconds: 9.5,
    format_name: 'wav',
    codec_name: 'pcm_s16le',
    sample_rate: 44100,
    channels: 2,
    bit_rate: 1411200,
    size_bytes: 2048,
  },
}

describe('FretRecorder above Fret', () => {
  let unregister: (() => void) | undefined

  beforeEach(() => {
    vi.clearAllMocks()
    window.localStorage.clear()
    window.location.hash = '#/beats'
    resetTakesStore()
    if (!URL.createObjectURL) {
      Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => 'blob:mock-take'), writable: true })
    }
    if (!URL.revokeObjectURL) {
      Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), writable: true })
    }
    publishBeatStatus({ ready: true, playing: false, recording: false, recordingStartedAt: null, genreId: 'post-punk', bpm: 142, root: 4, scale: 'minor' })
  })

  afterEach(() => {
    unregister?.()
    unregister = undefined
    resetTakesStore()
    cleanup()
  })

  it('renders the music recorder above Fret and dispatches band record start/stop actions', () => {
    const received: BeatAction[] = []
    unregister = registerBeatHandler((action) => received.push(action))

    render(<ChatBar route="beats" />)

    const recorder = screen.getByLabelText('Fret music recorder')
    const composer = screen.getByLabelText('Message Fret')
    // Recorder sits directly above Fret's composer in the DOM.
    expect(recorder.compareDocumentPosition(composer) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    const recButton = screen.getByRole('button', { name: 'Start recording take' })
    fireEvent.click(recButton)
    expect(received).toEqual([{ type: 'record', on: true }])

    act(() => {
      publishBeatStatus({ ready: true, playing: true, recording: true, recordingStartedAt: Date.now() - 3000, genreId: 'post-punk', bpm: 142, root: 4, scale: 'minor' })
    })
    const stopButton = screen.getByRole('button', { name: 'Stop recording take' })
    fireEvent.click(stopButton)
    expect(received).toEqual([{ type: 'record', on: true }, { type: 'record', on: false }])
  })

  it('displays saved takes, renames them, ingests them into the pipeline, and opens Stem Lab', async () => {
    apiMocks.uploadProject.mockResolvedValue(sampleProject)
    addTake({
      blob: new Blob(['wav-data'], { type: 'audio/wav' }),
      extension: 'wav',
      mimeType: 'audio/wav',
      durationSeconds: 9.5,
      source: 'band',
      genreId: 'post-punk',
      bpm: 142,
    })

    render(<ChatBar route="beats" />)

    fireEvent.click(screen.getByRole('button', { name: /Takes \(1\)/ }))
    expect(screen.getByRole('region', { name: 'Saved takes' })).toBeInTheDocument()

    // Rename take inline.
    fireEvent.click(screen.getByRole('button', { name: 'Post Punk 142 BPM · Take 1' }))
    const renameInput = screen.getByLabelText('Rename take')
    fireEvent.change(renameInput, { target: { value: 'Chorus Jam' } })
    fireEvent.keyDown(renameInput, { key: 'Enter' })
    expect(screen.getByRole('button', { name: 'Chorus Jam' })).toBeInTheDocument()

    // Ingest into backend pipeline.
    fireEvent.click(screen.getAllByRole('button', { name: 'Ingest' })[0])

    await waitFor(() => {
      expect(apiMocks.uploadProject).toHaveBeenCalledTimes(1)
      expect(screen.getByText('In Stem Lab')).toBeInTheDocument()
    })

    // Navigate to Stem Lab with the ingested take selected.
    fireEvent.click(screen.getByRole('button', { name: 'Open in Stem Lab →' }))
    expect(window.location.hash).toBe('#/stems')
  })

  it('lets Fret chat commands ingest the latest saved take', async () => {
    apiMocks.uploadProject.mockResolvedValue(sampleProject)
    addTake({
      blob: new Blob(['riff'], { type: 'audio/wav' }),
      extension: 'wav',
      mimeType: 'audio/wav',
      durationSeconds: 6,
      source: 'band',
      genreId: 'metal',
      bpm: 165,
    })

    render(<ChatBar route="beats" />)
    const input = screen.getByLabelText('Message Fret')
    fireEvent.change(input, { target: { value: 'ingest my take' } })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    await waitFor(() => {
      expect(apiMocks.uploadProject).toHaveBeenCalledTimes(1)
    })
  })
})
