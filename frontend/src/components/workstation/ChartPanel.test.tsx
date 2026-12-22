import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import * as api from '../../services/api'
import type { Project, ProjectChart } from '../../types'
import { ChartPanel } from './ChartPanel'

vi.mock('../../services/api', () => ({
  getChart: vi.fn(),
  transcribeChart: vi.fn(),
  saveChart: vi.fn(),
  chartMidiUrl: vi.fn(() => '/api/projects/p1/charts/bass/midi'),
}))

const mockProject: Project = {
  id: 'p1',
  title: 'Post Punk Baseline',
  original_filename: 'baseline.wav',
  stored_filename: 'original.wav',
  content_type: 'audio/wav',
  sha256: 'abc123',
  created_at: '2026-12-21T00:00:00Z',
  audio: {
    format_name: 'wav',
    codec_name: 'pcm_s16le',
    duration_seconds: 12,
    sample_rate: 44100,
    channels: 2,
    bit_rate: 1411200,
    size_bytes: 123456,
  },
}

const mockChart: ProjectChart = {
  schema_version: 1,
  project_id: 'p1',
  target: 'bass',
  tuning_id: 'bass-standard',
  provider: 'riffmancer-spectral-monophonic',
  model_version: '1.0',
  basic_pitch_available: false,
  source_audio: 'bass_stem',
  transcribed_at: '2026-12-21T00:00:00Z',
  edited: false,
  notes: [
    { id: 'n1', start_seconds: 0.2, end_seconds: 0.7, pitch_midi: 28, confidence: 0.88, edited: false, string_index: 3, fret: 0 },
    { id: 'n2', start_seconds: 0.8, end_seconds: 1.4, pitch_midi: 33, confidence: 0.45, edited: false, string_index: 2, fret: 0 },
  ],
}

describe('ChartPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(api.getChart).mockResolvedValue(null)
    vi.mocked(api.transcribeChart).mockResolvedValue(mockChart)
    vi.mocked(api.saveChart).mockImplementation(async (_id, _target, savedNotes, savedTuning) => ({
      ...mockChart,
      tuning_id: savedTuning ?? mockChart.tuning_id,
      edited: true,
      notes: savedNotes,
    }))
  })

  afterEach(() => {
    cleanup()
  })

  it('transcribes locally, shows honest fallback info, edits pitch/string, remaps tuning, and saves edits', async () => {
    const onSeek = vi.fn()
    render(<ChartPanel project={mockProject} currentTime={0.3} bpm={132} onSeek={onSeek} />)

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Transcribe bass locally/i })).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: /Transcribe bass locally/i }))

    await waitFor(() => {
      expect(screen.getByText('Local spectral tracker')).toBeInTheDocument()
      expect(screen.getByText('From bass stem')).toBeInTheDocument()
      expect(screen.getByText(/Optional Basic Pitch model is not installed/i)).toBeInTheDocument()
    })

    // Select note #2 (A1 on open A string, fret 0)
    const note2 = screen.getByRole('button', { name: /Note 2: A1 on string A fret 0/i })
    fireEvent.click(note2)
    expect(onSeek).toHaveBeenCalledWith(0.8)

    // Switch string moves A1 from open A string (fret 0) to E string fret 5
    fireEvent.click(screen.getByRole('button', { name: 'Switch string' }))
    expect(screen.getByRole('button', { name: /Note 2: A1 on string E fret 5/i })).toBeInTheDocument()

    // Shift pitch up +1 semitone (A1 -> A#1)
    fireEvent.click(screen.getByRole('button', { name: 'Pitch +1 st' }))
    expect(screen.getByRole('button', { name: /Note 2: A#1/i })).toBeInTheDocument()

    // Remap tuning to Drop D (E1 moves from fret 0 to fret 2 on low D string)
    fireEvent.change(screen.getByLabelText('Chart tuning'), { target: { value: 'bass-drop-d' } })
    expect(screen.getByRole('button', { name: /Note 1: E1 on string D fret 2/i })).toBeInTheDocument()

    // Save edits persists tuning + edited notes
    fireEvent.click(screen.getByRole('button', { name: 'Save edits' }))
    await waitFor(() => {
      expect(api.saveChart).toHaveBeenCalledTimes(1)
    })
    const [, targetArg, savedNotes, savedTuning] = vi.mocked(api.saveChart).mock.calls[0]
    expect(targetArg).toBe('bass')
    expect(savedTuning).toBe('bass-drop-d')
    expect(savedNotes[1].pitch_midi).toBe(34)
    expect(savedNotes[1].edited).toBe(true)
  })

  it('supports offline starter tab editing and MIDI export without an active project', () => {
    const createObjectURL = vi.fn(() => 'blob:mock-midi')
    const revokeObjectURL = vi.fn()
    Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, writable: true })
    Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectURL, writable: true })

    render(<ChartPanel bpm={140} />)

    fireEvent.click(screen.getByRole('button', { name: 'Load editable starter tab' }))
    expect(screen.getByRole('region', { name: 'Synchronized tablature' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Export MIDI/i }))
    expect(createObjectURL).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('status')).toHaveTextContent(/Exported 8 notes as riffmancer-tab-bass\.mid/i)
  })
})
