import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultPracticeState, legacyPracticeStorageKey } from './store'
import type { PracticeRepository, WorkspaceManifest } from './repository'
import { WorkspaceConflictError } from './repository'
import { usePracticeProject } from './usePracticeProject'

function manifest(projectId: string, revision = 0): WorkspaceManifest {
  return {
    schemaVersion: 1,
    revision,
    projectId,
    updatedAt: null,
    practice: defaultPracticeState(projectId),
  }
}

describe('usePracticeProject', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    window.localStorage.clear()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('debounces saves and uses the latest revision', async () => {
    const repository: PracticeRepository = {
      getWorkspace: vi.fn(async () => manifest('project-1', 6)),
      saveWorkspace: vi.fn(async (_id, update) => ({
        ...manifest('project-1', update.expectedRevision + 1),
        practice: update.practice,
      })),
    }
    const { result } = renderHook(() => usePracticeProject('project-1', 120, { repository }))
    await act(async () => Promise.resolve())

    act(() => result.current.setState((state) => ({ ...state, playbackRate: 1.7 })))
    await act(async () => vi.advanceTimersByTimeAsync(299))
    expect(repository.saveWorkspace).not.toHaveBeenCalled()
    await act(async () => vi.advanceTimersByTimeAsync(1))

    expect(repository.saveWorkspace).toHaveBeenCalledTimes(1)
    expect(repository.saveWorkspace).toHaveBeenCalledWith('project-1', expect.objectContaining({
      expectedRevision: 6,
      practice: expect.objectContaining({ playbackRate: 1.5 }),
    }), expect.any(AbortSignal))
    await act(async () => Promise.resolve())
    expect(result.current.revision).toBe(7)
  })

  it('exposes a conflict without retrying', async () => {
    const repository: PracticeRepository = {
      getWorkspace: vi.fn(async () => manifest('project-1', 2)),
      saveWorkspace: vi.fn(async () => { throw new WorkspaceConflictError('Changed elsewhere') }),
    }
    const { result } = renderHook(() => usePracticeProject('project-1', 120, { repository }))
    await act(async () => Promise.resolve())
    act(() => result.current.setState((state) => ({ ...state, metronomeEnabled: true })))
    await act(async () => vi.advanceTimersByTimeAsync(300))

    expect(result.current.conflict).toBe(true)
    expect(result.current.saveStatus).toBe('conflict')
    expect(repository.saveWorkspace).toHaveBeenCalledTimes(1)
    await act(async () => vi.advanceTimersByTimeAsync(2000))
    expect(repository.saveWorkspace).toHaveBeenCalledTimes(1)
  })

  it('ignores corrupt legacy storage and migrates one valid legacy record', async () => {
    window.localStorage.setItem(legacyPracticeStorageKey('broken'), '{nope')
    window.localStorage.setItem(legacyPracticeStorageKey('legacy'), JSON.stringify({
      ...defaultPracticeState('legacy'),
      playbackRate: 0.75,
    }))
    const repository: PracticeRepository = {
      getWorkspace: vi.fn(async (id) => manifest(id)),
      saveWorkspace: vi.fn(async (id, update) => ({ ...manifest(id, 1), practice: update.practice })),
    }

    const broken = renderHook(() => usePracticeProject('broken', 120, { repository }))
    await act(async () => Promise.resolve())
    expect(broken.result.current.state.playbackRate).toBe(1)
    broken.unmount()

    const legacy = renderHook(() => usePracticeProject('legacy', 120, { repository }))
    await act(async () => Promise.resolve())
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(legacy.result.current.state.playbackRate).toBe(0.75)
    expect(repository.saveWorkspace).toHaveBeenCalledWith('legacy', expect.objectContaining({
      expectedRevision: 0,
      practice: expect.objectContaining({ playbackRate: 0.75 }),
    }), expect.any(AbortSignal))
    expect(window.localStorage.getItem(legacyPracticeStorageKey('legacy'))).toBeNull()
  })

  it('cancels an old load and ignores a late save after switching projects', async () => {
    let resolveOldLoad!: (value: WorkspaceManifest) => void
    let resolveOldSave!: (value: WorkspaceManifest) => void
    const repository: PracticeRepository = {
      getWorkspace: vi.fn((id: string): Promise<WorkspaceManifest> => id === 'old'
        ? new Promise<WorkspaceManifest>((resolve) => { resolveOldLoad = resolve })
        : Promise.resolve(manifest('new', 10))),
      saveWorkspace: vi.fn((id: string, update): Promise<WorkspaceManifest> => id === 'old'
        ? new Promise<WorkspaceManifest>((resolve) => { resolveOldSave = resolve })
        : Promise.resolve({ ...manifest(id, update.expectedRevision + 1), practice: update.practice })),
    }
    const { result, rerender } = renderHook(
      ({ id }) => usePracticeProject(id, 120, { repository }),
      { initialProps: { id: 'old' } },
    )
    rerender({ id: 'new' })
    await act(async () => Promise.resolve())
    resolveOldLoad(manifest('old', 99))
    await act(async () => Promise.resolve())
    expect(result.current.state.projectId).toBe('new')
    expect(result.current.revision).toBe(10)

    rerender({ id: 'old' })
    resolveOldLoad(manifest('old', 1))
    await act(async () => Promise.resolve())
    act(() => result.current.setState((state) => ({ ...state, metronomeBpm: 140 })))
    await act(async () => vi.advanceTimersByTimeAsync(300))
    rerender({ id: 'new' })
    await act(async () => Promise.resolve())
    resolveOldSave({ ...manifest('old', 2), practice: { ...defaultPracticeState('old'), metronomeBpm: 140 } })
    await act(async () => Promise.resolve())
    expect(result.current.state.projectId).toBe('new')
    expect(result.current.revision).toBe(10)
  })
})
