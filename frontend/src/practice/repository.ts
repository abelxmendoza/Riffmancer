import { getWorkspacePayload, saveWorkspacePayload } from '../services/api'
import type { WorkspaceManifestPayload, WorkspacePracticePayload } from '../types'
import { normalizePracticeState } from './store'
import type { PracticeProjectState, WorkspaceManifest, WorkspaceUpdate } from './types'

export type { WorkspaceManifest, WorkspaceUpdate } from './types'

export interface PracticeRepository {
  getWorkspace: (projectId: string, signal?: AbortSignal) => Promise<WorkspaceManifest>
  saveWorkspace: (projectId: string, update: WorkspaceUpdate, signal?: AbortSignal) => Promise<WorkspaceManifest>
}

export class WorkspaceConflictError extends Error {
  constructor(message = 'Workspace changed in another tab.') {
    super(message)
    this.name = 'WorkspaceConflictError'
  }
}

function fromPayload(payload: WorkspaceManifestPayload): WorkspaceManifest {
  const practice: PracticeProjectState = normalizePracticeState({
    version: 1,
    projectId: payload.project_id,
    loop: payload.practice.loop ? {
      enabled: payload.practice.loop.enabled,
      startSeconds: payload.practice.loop.start_seconds,
      endSeconds: payload.practice.loop.end_seconds,
    } : null,
    markers: payload.practice.markers.map((marker) => ({
      id: marker.id,
      label: marker.label,
      timeSeconds: marker.time_seconds,
    })),
    playbackRate: payload.practice.playback_rate,
    pitchSemitones: payload.practice.pitch_semitones,
    metronomeEnabled: payload.practice.metronome_enabled,
    metronomeBpm: payload.practice.metronome_bpm,
  })
  return {
    schemaVersion: payload.schema_version,
    revision: payload.revision,
    projectId: payload.project_id,
    updatedAt: payload.updated_at,
    practice,
  }
}

function toPayload(practice: PracticeProjectState): WorkspacePracticePayload {
  return {
    loop: practice.loop ? {
      enabled: practice.loop.enabled,
      start_seconds: practice.loop.startSeconds,
      end_seconds: practice.loop.endSeconds,
    } : null,
    markers: practice.markers.map((marker) => ({
      id: marker.id,
      label: marker.label,
      time_seconds: marker.timeSeconds,
    })),
    playback_rate: practice.playbackRate,
    pitch_semitones: practice.pitchSemitones,
    metronome_enabled: practice.metronomeEnabled,
    metronome_bpm: practice.metronomeBpm,
  }
}

export async function getWorkspace(projectId: string, signal?: AbortSignal): Promise<WorkspaceManifest> {
  return fromPayload(await getWorkspacePayload(projectId, signal))
}

export async function saveWorkspace(
  projectId: string,
  update: WorkspaceUpdate,
  signal?: AbortSignal,
): Promise<WorkspaceManifest> {
  try {
    const practice = normalizePracticeState(update.practice, projectId)
    return fromPayload(await saveWorkspacePayload(projectId, {
      expected_revision: update.expectedRevision,
      practice: toPayload(practice),
    }, signal))
  } catch (error) {
    if ((error as Error & { status?: number }).status === 409) {
      throw new WorkspaceConflictError(error instanceof Error ? error.message : undefined)
    }
    throw error
  }
}

export const practiceRepository: PracticeRepository = { getWorkspace, saveWorkspace }
