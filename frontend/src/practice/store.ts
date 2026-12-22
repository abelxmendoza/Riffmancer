import type { LoopRegion, PracticeMarker, PracticeProjectState } from './types'

const STORAGE_PREFIX = 'riffmancer.practice.v1.'

export const MIN_SPEED = 0.5
export const MAX_SPEED = 1.5
export const MIN_PITCH = -6
export const MAX_PITCH = 6

export function defaultPracticeState(projectId: string, bpm = 120): PracticeProjectState {
  return {
    version: 1,
    projectId,
    loop: null,
    markers: [],
    playbackRate: 1,
    pitchSemitones: 0,
    metronomeEnabled: false,
    metronomeBpm: clampBpm(bpm),
  }
}

export function clampBpm(bpm: number): number {
  if (!Number.isFinite(bpm)) return 120
  return Math.max(40, Math.min(240, Math.round(bpm)))
}

export function clampSpeed(rate: number): number {
  if (!Number.isFinite(rate)) return 1
  return Math.round(Math.max(MIN_SPEED, Math.min(MAX_SPEED, rate)) * 100) / 100
}

export function clampPitch(semitones: number): number {
  if (!Number.isFinite(semitones)) return 0
  return Math.max(MIN_PITCH, Math.min(MAX_PITCH, Math.round(semitones)))
}

export function clampLoopRegion(
  startSeconds: number,
  endSeconds: number,
  durationSeconds: number,
  enabled = true,
): LoopRegion | null {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0.25) return null
  const a = Math.max(0, Math.min(durationSeconds, startSeconds))
  const b = Math.max(0, Math.min(durationSeconds, endSeconds))
  const start = Math.min(a, b)
  const end = Math.max(a, b)
  if (end - start < 0.25) return null
  return {
    enabled,
    startSeconds: Math.round(start * 100) / 100,
    endSeconds: Math.round(end * 100) / 100,
  }
}

export function addPracticeMarker(
  markers: PracticeMarker[],
  timeSeconds: number,
  label?: string,
): PracticeMarker[] {
  const safeTime = Math.max(0, Math.round(timeSeconds * 100) / 100)
  const nextLabel = label?.trim() || `Marker ${markers.length + 1}`
  const created: PracticeMarker = {
    id: `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    label: nextLabel,
    timeSeconds: safeTime,
  }
  return [...markers, created].sort((a, b) => a.timeSeconds - b.timeSeconds)
}

export function removePracticeMarker(markers: PracticeMarker[], id: string): PracticeMarker[] {
  return markers.filter((marker) => marker.id !== id)
}

export function exportPracticeJson(state: PracticeProjectState): string {
  return JSON.stringify(state, null, 2)
}

function defaultStorage(): Storage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage
  } catch {
    return undefined
  }
}

export function loadPracticeState(
  projectId: string,
  durationSeconds = 0,
  storage: Pick<Storage, 'getItem'> | undefined = defaultStorage(),
): PracticeProjectState {
  const fallback = defaultPracticeState(projectId)
  try {
    const raw = storage?.getItem(`${STORAGE_PREFIX}${projectId}`)
    if (!raw) return fallback
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return fallback
    const candidate = parsed as Partial<PracticeProjectState>
    const rawLoop = candidate.loop
    const loop = rawLoop
      && typeof rawLoop.startSeconds === 'number'
      && typeof rawLoop.endSeconds === 'number'
      ? (durationSeconds > 0
        ? clampLoopRegion(rawLoop.startSeconds, rawLoop.endSeconds, durationSeconds, Boolean(rawLoop.enabled))
        : {
          enabled: Boolean(rawLoop.enabled),
          startSeconds: Math.max(0, rawLoop.startSeconds),
          endSeconds: Math.max(0, rawLoop.endSeconds),
        })
      : null
    const markers = Array.isArray(candidate.markers)
      ? candidate.markers
        .filter((item): item is PracticeMarker => Boolean(
          item
          && typeof item.id === 'string'
          && typeof item.label === 'string'
          && typeof item.timeSeconds === 'number'
          && Number.isFinite(item.timeSeconds),
        ))
        .sort((a, b) => a.timeSeconds - b.timeSeconds)
      : []
    return {
      version: 1,
      projectId,
      loop,
      markers,
      playbackRate: typeof candidate.playbackRate === 'number' ? clampSpeed(candidate.playbackRate) : 1,
      pitchSemitones: typeof candidate.pitchSemitones === 'number' ? clampPitch(candidate.pitchSemitones) : 0,
      metronomeEnabled: Boolean(candidate.metronomeEnabled),
      metronomeBpm: typeof candidate.metronomeBpm === 'number' ? clampBpm(candidate.metronomeBpm) : 120,
    }
  } catch {
    return fallback
  }
}

export function legacyPracticeStorageKey(projectId: string): string {
  return `${STORAGE_PREFIX}${projectId}`
}

export function loadLegacyPracticeState(
  projectId: string,
  durationSeconds = 0,
  storage: Pick<Storage, 'getItem'> | undefined = defaultStorage(),
): PracticeProjectState | null {
  try {
    const raw = storage?.getItem(legacyPracticeStorageKey(projectId))
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    return loadPracticeState(projectId, durationSeconds, { getItem: () => raw })
  } catch {
    return null
  }
}

export function removeLegacyPracticeState(
  projectId: string,
  storage: Pick<Storage, 'removeItem'> | undefined = defaultStorage(),
): void {
  try {
    storage?.removeItem(legacyPracticeStorageKey(projectId))
  } catch {
    // Storage unavailable.
  }
}

export function normalizePracticeState(
  state: PracticeProjectState,
  projectId = state.projectId,
  durationSeconds = 0,
): PracticeProjectState {
  const loop = state.loop
    ? (durationSeconds > 0
      ? clampLoopRegion(state.loop.startSeconds, state.loop.endSeconds, durationSeconds, state.loop.enabled)
      : state.loop)
    : null
  return {
    ...state,
    version: 1,
    projectId,
    loop,
    playbackRate: clampSpeed(state.playbackRate),
    pitchSemitones: clampPitch(state.pitchSemitones),
    metronomeBpm: clampBpm(state.metronomeBpm),
  }
}

export function savePracticeState(
  state: PracticeProjectState,
  storage: Pick<Storage, 'setItem'> | undefined = defaultStorage(),
): void {
  try {
    storage?.setItem(`${STORAGE_PREFIX}${state.projectId}`, JSON.stringify(state))
  } catch {
    // Storage unavailable.
  }
}
