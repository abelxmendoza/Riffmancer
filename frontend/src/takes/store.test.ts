import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Project, SeparationJob } from '../types'

const mocks = vi.hoisted(() => ({
  uploadProject: vi.fn(),
  startSeparation: vi.fn(),
  getSeparation: vi.fn(),
}))

vi.mock('../services/api', () => ({
  uploadProject: mocks.uploadProject,
  startSeparation: mocks.startSeparation,
  getSeparation: mocks.getSeparation,
}))

import {
  addTake,
  analyzeStoredTake,
  consumePendingProjectId,
  deleteTake,
  getAutoIngest,
  getTakes,
  ingestTake,
  openProjectInStemLab,
  PROJECT_INGESTED_EVENT,
  renameTake,
  resetTakesStore,
  setAutoIngest,
  slugifyFilename,
  updateTakeSettings,
} from './store'

const sampleProject: Project = {
  id: 'proj-1',
  title: 'post-punk-142-bpm-take-1',
  original_filename: 'post-punk-142-bpm-take-1.wav',
  stored_filename: 'post-punk-142-bpm-take-1.wav',
  content_type: 'audio/wav',
  sha256: 'abc123',
  created_at: '2026-12-13T20:00:00Z',
  audio: {
    duration_seconds: 12.5,
    format_name: 'wav',
    codec_name: 'pcm_s16le',
    sample_rate: 44100,
    channels: 2,
    bit_rate: 1411200,
    size_bytes: 1200,
  },
}

const queuedJob: SeparationJob = {
  id: 'job-1',
  project_id: 'proj-1',
  provider: 'demucs-htdemucs',
  status: 'queued',
  stage: 'Waiting for the separation worker',
  progress: null,
  error_code: null,
  error_message: null,
  created_at: '2026-12-13T20:00:01Z',
  started_at: null,
  finished_at: null,
  stems: {},
}

const completedJob: SeparationJob = {
  ...queuedJob,
  status: 'completed',
  stage: 'Four stems are ready',
  finished_at: '2026-12-13T20:00:05Z',
}

describe('takes store', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.localStorage.clear()
    resetTakesStore()
    if (!URL.createObjectURL) {
      Object.defineProperty(URL, 'createObjectURL', { value: vi.fn(() => 'blob:mock'), writable: true })
    }
    if (!URL.revokeObjectURL) {
      Object.defineProperty(URL, 'revokeObjectURL', { value: vi.fn(), writable: true })
    }
  })

  afterEach(() => {
    resetTakesStore()
    vi.useRealTimers()
  })

  it('creates, names, renames, and deletes takes safely', () => {
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:take-1')

    const take = addTake({
      blob: new Blob(['abc'], { type: 'audio/wav' }),
      extension: 'wav',
      mimeType: 'audio/wav',
      durationSeconds: 8.4,
      source: 'band',
      genreId: 'post-punk',
      bpm: 142,
    })

    expect(take.name).toBe('Post Punk 142 BPM · Take 1')
    expect(take.filename).toBe('post-punk-142-bpm-take-1.wav')
    expect(getTakes()).toHaveLength(1)

    renameTake(take.id, 'Dark Verse Riff!')
    expect(getTakes()[0].name).toBe('Dark Verse Riff!')
    expect(getTakes()[0].filename).toBe('dark-verse-riff.wav')

    deleteTake(take.id)
    expect(getTakes()).toHaveLength(0)
    expect(revokeSpy).toHaveBeenCalledWith('blob:take-1')
  })

  it('ingests a take into /api/projects and emits PROJECT_INGESTED_EVENT', async () => {
    mocks.uploadProject.mockImplementation(async (_file: File, onProgress: (p: number) => void) => {
      onProgress(50)
      onProgress(100)
      return sampleProject
    })

    const received: Project[] = []
    const onIngested = (event: Event) => received.push((event as CustomEvent<Project>).detail)
    window.addEventListener(PROJECT_INGESTED_EVENT, onIngested)

    const take = addTake({
      blob: new Blob(['riff'], { type: 'audio/wav' }),
      extension: 'wav',
      mimeType: 'audio/wav',
      durationSeconds: 12.5,
      source: 'band',
      genreId: 'metal',
      bpm: 165,
    })

    const project = await ingestTake(take.id)
    window.removeEventListener(PROJECT_INGESTED_EVENT, onIngested)

    expect(project).toEqual(sampleProject)
    expect(mocks.uploadProject).toHaveBeenCalledTimes(1)
    expect(received).toEqual([sampleProject])
    expect(getTakes()[0].ingest).toEqual({ status: 'ingested', project: sampleProject })
  })

  it('ingests and separates a take, polling until completed', async () => {
    vi.useFakeTimers()
    mocks.uploadProject.mockResolvedValue(sampleProject)
    mocks.startSeparation.mockResolvedValue(queuedJob)
    mocks.getSeparation.mockResolvedValue(completedJob)

    const take = addTake({
      blob: new Blob(['riff'], { type: 'audio/wav' }),
      extension: 'wav',
      mimeType: 'audio/wav',
      durationSeconds: 10,
      source: 'mic',
    })

    await ingestTake(take.id, { separate: true })
    expect(getTakes()[0].ingest).toEqual({ status: 'separating', project: sampleProject, job: queuedJob })

    await vi.advanceTimersByTimeAsync(850)
    expect(getTakes()[0].ingest).toEqual({ status: 'separated', project: sampleProject, job: completedJob })
  })

  it('preserves local take and records actionable error when backend is unreachable', async () => {
    mocks.uploadProject.mockRejectedValue(new Error('Could not reach the local Riffmancer service.'))

    const take = addTake({
      blob: new Blob(['riff'], { type: 'audio/wav' }),
      extension: 'wav',
      mimeType: 'audio/wav',
      durationSeconds: 5,
      source: 'band',
      genreId: 'punk',
      bpm: 180,
    })

    const result = await ingestTake(take.id)
    expect(result).toBeUndefined()
    expect(getTakes()[0].ingest).toEqual({
      status: 'error',
      message: 'Could not reach the local Riffmancer service.',
    })
  })

  it('ignores a late ingestion result after the take is deleted', async () => {
    let resolveUpload!: (project: Project) => void
    mocks.uploadProject.mockImplementation(() => new Promise<Project>((resolve) => { resolveUpload = resolve }))
    const take = addTake({
      blob: new Blob(['late'], { type: 'audio/wav' }), extension: 'wav', mimeType: 'audio/wav',
      durationSeconds: 2, source: 'mic',
    })
    const received = vi.fn()
    window.addEventListener(PROJECT_INGESTED_EVENT, received)
    const pending = ingestTake(take.id)
    deleteTake(take.id)
    resolveUpload(sampleProject)

    expect(await pending).toBeUndefined()
    expect(getTakes()).toHaveLength(0)
    expect(received).not.toHaveBeenCalled()
    window.removeEventListener(PROJECT_INGESTED_EVENT, received)
  })

  it('auto-ingests newly added takes when auto-ingest is turned on', async () => {
    mocks.uploadProject.mockResolvedValue(sampleProject)
    setAutoIngest(true)
    expect(getAutoIngest()).toBe(true)

    addTake({
      blob: new Blob(['auto'], { type: 'audio/wav' }),
      extension: 'wav',
      mimeType: 'audio/wav',
      durationSeconds: 4,
      source: 'band',
      genreId: 'reggaeton',
      bpm: 95,
    })

    await vi.waitFor(() => {
      expect(mocks.uploadProject).toHaveBeenCalledTimes(1)
      expect(getTakes()[0].ingest.status).toBe('ingested')
    })
  })

  it('stores pending Stem Lab project id and slugs filenames cleanly', () => {
    expect(slugifyFilename('  My Riff #1! ', '.WAV')).toBe('my-riff-1.wav')
    openProjectInStemLab('proj-42')
    expect(window.location.hash).toBe('#/stems')
    expect(consumePendingProjectId()).toBe('proj-42')
    expect(consumePendingProjectId()).toBeUndefined()
  })

  it('stores vocal overdub alignment metadata and clamps latency trim', () => {
    const take = addTake({
      blob: new Blob(['vox'], { type: 'audio/wav' }),
      extension: 'wav',
      mimeType: 'audio/wav',
      durationSeconds: 12,
      source: 'mic',
      projectId: 'proj-99',
      startOffsetSeconds: 16.5,
    })
    expect(take.projectId).toBe('proj-99')
    expect(take.startOffsetSeconds).toBe(16.5)
    expect(take.vocalTone).toBe('clean')
    expect(take.latencyOffsetMs).toBe(0)

    updateTakeSettings(take.id, { latencyOffsetMs: 350, vocalTone: 'room' })
    expect(getTakes()[0].latencyOffsetMs).toBe(200)
    expect(getTakes()[0].vocalTone).toBe('room')

    updateTakeSettings(take.id, { latencyOffsetMs: -500 })
    expect(getTakes()[0].latencyOffsetMs).toBe(-200)
  })

  it('runs local vocal DSP analysis on a stored take and attaches report + custom FX', async () => {
    const take = addTake({
      blob: new Blob(['vox'], { type: 'audio/wav' }),
      extension: 'wav',
      mimeType: 'audio/wav',
      durationSeconds: 2,
      source: 'mic',
    })

    const sampleRate = 22_050
    const samples = new Float32Array(sampleRate * 2)
    for (let i = 0; i < samples.length; i += 1) {
      samples[i] = 0.25 * Math.sin((2 * Math.PI * 220 * i) / sampleRate)
    }

    const report = await analyzeStoredTake(take.id, { genreId: 'post-punk' }, async () => ({ samples, sampleRate }))
    expect(report.pitch.lowNote).toBe('A3')
    expect(getTakes()[0].vocalReport?.pitch.lowNote).toBe('A3')

    updateTakeSettings(take.id, { vocalFx: report.recommendedFx[0] })
    expect(getTakes()[0].vocalFx?.id).toBe('tailored')
  })
})
