import { decodeAudioBlobToMono } from '../audio/decodeBlob'
import type { VocalTonePreset } from '../audio/VocalChain'
import { getGenre } from '../beatmaker/genres'
import { hrefFor } from '../lib/route'
import { analyzeVocalTake, type AnalyzeVocalOptions, type VocalTakeReport } from '../practice/vocalAnalyzer'
import { findVocalFxPreset, type VocalFxRecipe } from '../practice/vocalFx'
import { getSeparation, startSeparation, uploadProject } from '../services/api'
import type { Project, SeparationJob } from '../types'

export type TakeSource = 'band' | 'mic'

export type IngestState =
  | { status: 'local' }
  | { status: 'uploading'; progress: number }
  | { status: 'ingested'; project: Project }
  | { status: 'separating'; project: Project; job: SeparationJob }
  | { status: 'separated'; project: Project; job: SeparationJob }
  | { status: 'error'; message: string; project?: Project }

export interface RecordedTake {
  id: string
  name: string
  filename: string
  extension: string
  blob: Blob
  url: string
  mimeType: string
  sizeBytes: number
  durationSeconds: number
  createdAt: string
  source: TakeSource
  genreId?: string
  bpm?: number
  projectId?: string
  startOffsetSeconds?: number
  latencyOffsetMs?: number
  vocalTone?: VocalTonePreset
  vocalFx?: VocalFxRecipe
  vocalReport?: VocalTakeReport
  ingest: IngestState
}

export interface AddTakeInput {
  blob: Blob
  extension: string
  mimeType: string
  durationSeconds: number
  source: TakeSource
  genreId?: string
  bpm?: number
  name?: string
  projectId?: string
  startOffsetSeconds?: number
  latencyOffsetMs?: number
  vocalTone?: VocalTonePreset
}

export const PROJECT_INGESTED_EVENT = 'riffmancer:project-ingested'
export const SELECT_PROJECT_EVENT = 'riffmancer:select-project'
const PENDING_PROJECT_KEY = 'riffmancer.stemlab.pendingProjectId'
const AUTO_INGEST_KEY = 'riffmancer.recorder.autoIngest'

let takes: RecordedTake[] = []
let counter = 0
let autoIngest = loadAutoIngest()
const listeners = new Set<() => void>()
const pollTimers = new Map<string, number>()
const operationGenerations = new Map<string, number>()

function loadAutoIngest(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(AUTO_INGEST_KEY) === 'true'
  } catch {
    return false
  }
}

function notify() {
  listeners.forEach((listener) => listener())
}

export function slugifyFilename(name: string, extension: string): string {
  const cleanExt = extension.replace(/^\.+/, '').toLowerCase() || 'wav'
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120)
  return `${slug || 'riffmancer-take'}.${cleanExt}`
}

export function getTakes(): RecordedTake[] {
  return takes
}

export function subscribeTakes(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function getAutoIngest(): boolean {
  return autoIngest
}

export function setAutoIngest(enabled: boolean): void {
  autoIngest = enabled
  try {
    window.localStorage.setItem(AUTO_INGEST_KEY, enabled ? 'true' : 'false')
  } catch {
    /* storage blocked */
  }
  notify()
}

function updateTake(id: string, updater: (take: RecordedTake) => RecordedTake) {
  let changed = false
  takes = takes.map((take) => {
    if (take.id !== id) return take
    changed = true
    return updater(take)
  })
  if (changed) notify()
}

function stopPolling(id: string) {
  const timer = pollTimers.get(id)
  if (timer !== undefined) {
    window.clearInterval(timer)
    pollTimers.delete(id)
  }
}

export function addTake(input: AddTakeInput): RecordedTake {
  counter += 1
  const takeNumber = counter
  const id = `take-${Date.now()}-${takeNumber}`
  const defaultName = input.name?.trim() || (
    input.source === 'band' && input.genreId
      ? `${getGenre(input.genreId).name} ${input.bpm ?? ''} BPM · Take ${takeNumber}`.replace(/\s+/g, ' ').trim()
      : `Mic Take ${takeNumber}`
  )
  const extension = input.extension.replace(/^\.+/, '').toLowerCase() || 'wav'
  const url = typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
    ? URL.createObjectURL(input.blob)
    : ''

  const take: RecordedTake = {
    id,
    name: defaultName,
    filename: slugifyFilename(defaultName, extension),
    extension,
    blob: input.blob,
    url,
    mimeType: input.mimeType || input.blob.type || 'audio/wav',
    sizeBytes: input.blob.size,
    durationSeconds: Math.max(0, input.durationSeconds),
    createdAt: new Date().toISOString(),
    source: input.source,
    genreId: input.genreId,
    bpm: input.bpm,
    projectId: input.projectId,
    startOffsetSeconds: input.startOffsetSeconds,
    latencyOffsetMs: input.latencyOffsetMs ?? 0,
    vocalTone: input.vocalTone ?? (input.source === 'mic' ? 'clean' : 'raw'),
    ingest: { status: 'local' },
  }

  takes = [take, ...takes]
  operationGenerations.set(id, 0)
  notify()

  if (autoIngest) {
    void ingestTake(take.id)
  }

  return take
}

export function updateTakeSettings(
  id: string,
  settings: {
    latencyOffsetMs?: number
    vocalTone?: VocalTonePreset
    vocalFx?: VocalFxRecipe | null
    vocalReport?: VocalTakeReport
  },
): void {
  updateTake(id, (take) => ({
    ...take,
    ...(settings.latencyOffsetMs !== undefined
      ? { latencyOffsetMs: Math.max(-200, Math.min(200, Math.round(settings.latencyOffsetMs))) }
      : {}),
    ...(settings.vocalTone !== undefined
      ? { vocalTone: settings.vocalTone, vocalFx: findVocalFxPreset(settings.vocalTone) }
      : {}),
    ...(settings.vocalFx !== undefined
      ? { vocalFx: settings.vocalFx ?? undefined }
      : {}),
    ...(settings.vocalReport !== undefined ? { vocalReport: settings.vocalReport } : {}),
  }))
}

export async function analyzeStoredTake(
  id: string,
  options: AnalyzeVocalOptions = {},
  decode: (blob: Blob) => Promise<{ samples: Float32Array; sampleRate: number }> = decodeAudioBlobToMono,
): Promise<VocalTakeReport> {
  const take = takes.find((item) => item.id === id)
  if (!take) throw new Error('Take not found.')
  const { samples, sampleRate } = await decode(take.blob)
  const report = analyzeVocalTake(samples, sampleRate, options)
  updateTakeSettings(id, { vocalReport: report })
  return report
}

export function renameTake(id: string, nextName: string): void {
  const trimmed = nextName.trim()
  if (!trimmed) return
  updateTake(id, (take) => ({
    ...take,
    name: trimmed,
    filename: slugifyFilename(trimmed, take.extension),
  }))
}

export function deleteTake(id: string): void {
  const target = takes.find((take) => take.id === id)
  if (!target) return
  stopPolling(id)
  operationGenerations.set(id, (operationGenerations.get(id) ?? 0) + 1)
  if (target.url && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(target.url)
  }
  takes = takes.filter((take) => take.id !== id)
  notify()
}

function pollSeparation(takeId: string, project: Project) {
  stopPolling(takeId)
  const timer = window.setInterval(() => {
    void getSeparation(project.id)
      .then((job) => {
        if (!job) return
        if (job.status === 'completed') {
          stopPolling(takeId)
          updateTake(takeId, (current) => ({ ...current, ingest: { status: 'separated', project, job } }))
        } else if (job.status === 'failed' || job.status === 'interrupted') {
          stopPolling(takeId)
          updateTake(takeId, (current) => ({
            ...current,
            ingest: {
              status: 'error',
              project,
              message: job.error_message || 'Stem separation did not complete.',
            },
          }))
        } else {
          updateTake(takeId, (current) => ({ ...current, ingest: { status: 'separating', project, job } }))
        }
      })
      .catch((reason: unknown) => {
        stopPolling(takeId)
        updateTake(takeId, (current) => ({
          ...current,
          ingest: {
            status: 'error',
            project,
            message: reason instanceof Error ? reason.message : 'Could not refresh separation status.',
          },
        }))
      })
  }, 800)
  pollTimers.set(takeId, timer)
}

export async function startTakeSeparation(id: string): Promise<SeparationJob | undefined> {
  const take = takes.find((item) => item.id === id)
  if (!take) return undefined
  const project = 'project' in take.ingest ? take.ingest.project : undefined
  if (!project) return undefined

  try {
    const job = await startSeparation(project.id)
    if (job.status === 'completed') {
      updateTake(id, (current) => ({ ...current, ingest: { status: 'separated', project, job } }))
    } else if (job.status === 'failed' || job.status === 'interrupted') {
      updateTake(id, (current) => ({
        ...current,
        ingest: { status: 'error', project, message: job.error_message || 'Separation failed.' },
      }))
    } else {
      updateTake(id, (current) => ({ ...current, ingest: { status: 'separating', project, job } }))
      pollSeparation(id, project)
    }
    return job
  } catch (reason) {
    updateTake(id, (current) => ({
      ...current,
      ingest: {
        status: 'error',
        project,
        message: reason instanceof Error ? reason.message : 'Could not start stem separation.',
      },
    }))
    return undefined
  }
}

export async function ingestTake(id: string, options: { separate?: boolean } = {}): Promise<Project | undefined> {
  const take = takes.find((item) => item.id === id)
  if (!take) return undefined

  if (take.ingest.status === 'uploading' || take.ingest.status === 'separating') {
    return 'project' in take.ingest ? take.ingest.project : undefined
  }

  // If already ingested (or failed during separation after upload), reuse the existing project.
  if ('project' in take.ingest && take.ingest.project) {
    const existing = take.ingest.project
    if (options.separate) {
      await startTakeSeparation(id)
    }
    return existing
  }

  updateTake(id, (current) => ({ ...current, ingest: { status: 'uploading', progress: 0 } }))
  const generation = (operationGenerations.get(id) ?? 0) + 1
  operationGenerations.set(id, generation)
  try {
    const file = new File([take.blob], take.filename, { type: take.mimeType })
    const project = await uploadProject(file, (progress) => {
      if (operationGenerations.get(id) !== generation) return
      updateTake(id, (current) => (
        current.ingest.status === 'uploading'
          ? { ...current, ingest: { status: 'uploading', progress } }
          : current
      ))
    })

    if (operationGenerations.get(id) !== generation || !takes.some((item) => item.id === id)) {
      return undefined
    }

    updateTake(id, (current) => ({ ...current, ingest: { status: 'ingested', project } }))

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent<Project>(PROJECT_INGESTED_EVENT, { detail: project }))
    }

    if (options.separate) {
      await startTakeSeparation(id)
    }
    return project
  } catch (reason) {
    if (operationGenerations.get(id) !== generation || !takes.some((item) => item.id === id)) {
      return undefined
    }
    const message = reason instanceof Error ? reason.message : 'Could not send take to the local ingestion pipeline.'
    updateTake(id, (current) => ({ ...current, ingest: { status: 'error', message } }))
    return undefined
  }
}

export function openProjectInStemLab(projectId: string): void {
  try {
    window.localStorage.setItem(PENDING_PROJECT_KEY, projectId)
  } catch {
    /* storage blocked */
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent<string>(SELECT_PROJECT_EVENT, { detail: projectId }))
    if (window.location.hash !== hrefFor('stems')) {
      window.location.hash = hrefFor('stems')
    }
  }
}

export function consumePendingProjectId(): string | undefined {
  try {
    const id = window.localStorage.getItem(PENDING_PROJECT_KEY)
    if (!id) return undefined
    window.localStorage.removeItem(PENDING_PROJECT_KEY)
    return id
  } catch {
    return undefined
  }
}

/** Test-only helper to clear takes and timers between cases. */
export function resetTakesStore(): void {
  for (const take of takes) {
    stopPolling(take.id)
    if (take.url && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(take.url)
    }
  }
  takes = []
  operationGenerations.clear()
  counter = 0
  autoIngest = false
  notify()
}
