import { afterEach, describe, expect, it, vi } from 'vitest'
import { defaultPracticeState } from './store'
import { getWorkspace, saveWorkspace, WorkspaceConflictError } from './repository'

describe('practice workspace repository', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('loads the backend manifest and converts it to frontend practice state', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      schema_version: 1,
      revision: 4,
      project_id: 'project-1',
      updated_at: '2026-12-21T10:00:00Z',
      practice: {
        loop: { enabled: true, start_seconds: 3, end_seconds: 9 },
        markers: [{ id: 'chorus', label: 'Chorus', time_seconds: 3 }],
        playback_rate: 1.7,
        pitch_semitones: -2,
        metronome_enabled: true,
        metronome_bpm: 132,
      },
    }), { status: 200 })))

    const manifest = await getWorkspace('project-1')

    expect(manifest.revision).toBe(4)
    expect(manifest.practice.playbackRate).toBe(1.5)
    expect(manifest.practice.loop).toEqual({ enabled: true, startSeconds: 3, endSeconds: 9 })
    expect(fetch).toHaveBeenCalledWith('/api/projects/project-1/workspace', expect.objectContaining({ signal: undefined }))
  })

  it('saves a complete practice state with the expected revision', async () => {
    const practice = { ...defaultPracticeState('project-1'), playbackRate: 1.5 }
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => new Response(JSON.stringify({
      schema_version: 1,
      revision: 8,
      project_id: 'project-1',
      updated_at: '2026-12-21T10:00:01Z',
      practice: JSON.parse(String(init?.body)).practice,
    }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    const saved = await saveWorkspace('project-1', { expectedRevision: 7, practice })

    expect(saved.revision).toBe(8)
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({
      expected_revision: 7,
      practice: expect.objectContaining({ playback_rate: 1.5, pitch_semitones: 0 }),
    })
  })

  it('surfaces revision conflicts as a typed error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ detail: 'Changed elsewhere' }), { status: 409 })))

    await expect(saveWorkspace('project-1', {
      expectedRevision: 1,
      practice: defaultPracticeState('project-1'),
    })).rejects.toBeInstanceOf(WorkspaceConflictError)
  })
})
