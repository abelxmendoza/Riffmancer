import { describe, expect, it } from 'vitest'
import type { Project, SeparationJob } from '../types'
import { acceptsFile, entryFor, importForLive, type ImportApi, type ImportStage } from './importSong'

const project = { id: 'p1', title: 'Live at the garage' } as Project
const job = (status: SeparationJob['status'], extra: Partial<SeparationJob> = {}) => ({ id: 'j', project_id: 'p1', status, stage: 'Separating', progress: 40, error_message: null, ...extra }) as SeparationJob

function fakeApi(statuses: (SeparationJob | null)[]): ImportApi & { started: number } {
  const api = {
    started: 0,
    upload: async (_file: File, onProgress: (n: number) => void) => { onProgress(50); onProgress(100); return project },
    start: async () => { api.started += 1; return job('queued') },
    status: async () => (statuses.length ? statuses.shift()! : job('completed')),
    analyze: async () => ({ bpm: 141.6, key: 'E minor' }),
  }
  return api
}

describe('bring your own song to Live', () => {
  it('takes audio and phone videos, not other files', () => {
    expect(acceptsFile({ name: 'gig.MOV', type: 'video/quicktime' })).toBe(true)
    expect(acceptsFile({ name: 'demo.mp3', type: '' })).toBe(true)
    expect(acceptsFile({ name: 'voice', type: 'audio/x-m4a' })).toBe(true)
    expect(acceptsFile({ name: 'lyrics.pdf', type: 'application/pdf' })).toBe(false)
  })

  it('uploads, splits, finds tempo and key, and mutes your part', async () => {
    const api = fakeApi([null, job('running'), job('running'), job('completed')])
    const stages: ImportStage[] = []
    const entry = await importForLive(new File(['x'], 'gig.mp4', { type: 'video/mp4' }), ['bass'], api, (stage) => stages.push(stage), () => false, 0)
    expect(api.started).toBe(1)
    expect(entry?.controls.bass.muted).toBe(true)
    expect(entry?.controls.drums.muted).toBe(false)
    expect(entry?.bpm).toBe(142)
    expect(entry?.keyLabel).toBe('E minor')
    expect(stages[0]).toEqual({ step: 'uploading', percent: 0 })
    expect(stages.some((stage) => stage.step === 'splitting')).toBe(true)
    expect(stages.at(-1)?.step).toBe('done')
  })

  it('reports a failed split and a missing server', async () => {
    const failed: ImportStage[] = []
    const retried = fakeApi([job('failed', { error_message: 'old failure' }), job('failed', { error_message: 'Demucs is not installed' })])
    await importForLive(new File(['x'], 'a.wav'), ['vocals'], retried, (stage) => failed.push(stage), () => false, 0)
    // A failed earlier job is restarted once, then the new failure is reported.
    expect(retried.started).toBe(1)
    expect(failed.at(-1)).toEqual({ step: 'error', message: 'Demucs is not installed' })
    const offline: ImportStage[] = []
    const api = { ...fakeApi([]), upload: async () => { throw new Error('Could not reach the local Riffmancer service.') } }
    expect(await importForLive(new File(['x'], 'a.wav'), [], api, (stage) => offline.push(stage), () => false, 0)).toBeUndefined()
    expect(offline.at(-1)).toEqual({ step: 'error', message: 'Could not reach the local Riffmancer service.' })
  })

  it('keeps the default tempo when the guess is out of range', () => {
    expect(entryFor(project, [], { bpm: 12 }).bpm).toBe(entryFor(project, []).bpm)
  })
})
