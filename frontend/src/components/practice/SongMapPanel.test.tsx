import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultPracticeState } from '../../practice/store'
import type { AnalysisJob, Project } from '../../types'
import { getAnalysis, runAnalysis } from '../../services/api'
import { SongMapPanel } from './SongMapPanel'

vi.mock('../../services/api', () => ({ getAnalysis: vi.fn(), runAnalysis: vi.fn() }))

const project: Project = {
  id: 'project-1', title: 'Song', original_filename: 'song.wav', stored_filename: 'song.wav',
  content_type: 'audio/wav', sha256: 'abc', created_at: '2026-12-21T00:00:00Z',
  audio: { duration_seconds: 60, format_name: 'wav', codec_name: 'pcm', sample_rate: 44100, channels: 2, bit_rate: null, size_bytes: 10 },
}

function job(status: AnalysisJob['status'], stage: string): AnalysisJob {
  return {
    id: 'job-1', project_id: 'project-1', provider: 'local', status, stage,
    created_at: '2026-12-21T00:00:00Z', started_at: null, finished_at: null,
    error_code: null, error_message: null, result: status === 'completed' ? {
      schema_version: 1, project_id: 'project-1', analyzed_at: '2026-12-21T00:00:01Z', duration_seconds: 60,
      tempo: { status: 'completed', bpm: 120, confidence: 0.8, beats: [], provider: 'local', version: '1', error_message: null },
      harmony: { status: 'completed', key: 'A minor', root: 'A', mode: 'minor', confidence: 0.8, chords: [], provider: 'local', version: '1', error_message: null },
      sections: { status: 'completed', sections: [], provider: 'local', version: '1', error_message: null },
    } : null,
  }
}

describe('SongMapPanel background analysis', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => { vi.useRealTimers(); vi.clearAllMocks() })

  it('polls queued analysis and renders the completed result', async () => {
    vi.mocked(getAnalysis).mockResolvedValueOnce(null).mockResolvedValueOnce(job('completed', 'Ready'))
    vi.mocked(runAnalysis).mockResolvedValue(job('queued', 'Waiting for worker'))
    render(<SongMapPanel
      project={project} currentTime={0} practiceState={defaultPracticeState(project.id)}
      onSeek={vi.fn()} onSelectLoop={vi.fn()} onAddMarker={vi.fn()} onRemoveMarker={vi.fn()} onSyncBpm={vi.fn()}
    />)
    await act(async () => Promise.resolve())
    fireEvent.click(screen.getByRole('button', { name: /Analyze tempo/i }))
    await act(async () => Promise.resolve())
    expect(screen.getByText('Waiting for worker')).toBeInTheDocument()
    await act(async () => vi.advanceTimersByTimeAsync(800))
    expect(screen.getByText(/120 BPM/)).toBeInTheDocument()
    expect(getAnalysis).toHaveBeenCalledTimes(2)
  })
})
