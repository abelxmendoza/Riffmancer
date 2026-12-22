import type { Project, SeparationJob, StemName } from '../types'
import { defaultControls, makeEntry, type SetlistEntry } from './setlist'

/**
 * Bring your own song to Live: upload it (a finished song, a live recording, a phone video of a
 * gig), split it into vocals, drums, bass and the rest, and add it to the setlist with your part
 * muted. The splitting runs in the local Riffmancer server.
 */

export type ImportStage =
  | { step: 'uploading'; percent: number }
  | { step: 'splitting'; detail: string; percent?: number }
  | { step: 'done'; entry: SetlistEntry }
  | { step: 'error'; message: string }

export interface ImportApi {
  upload: (file: File, onProgress: (percent: number) => void) => Promise<Project>
  start: (projectId: string) => Promise<SeparationJob>
  status: (projectId: string) => Promise<SeparationJob | null>
  analyze?: (projectId: string) => Promise<{ bpm?: number | null; key?: string | null }>
}

/** What you can take over in a split song. "other" is the guitars, keys and everything else. */
export const PLAYABLE_STEMS: { stem: StemName; label: string }[] = [
  { stem: 'vocals', label: '🎤 Vocals' },
  { stem: 'drums', label: '🥁 Drums' },
  { stem: 'bass', label: '🎸 Bass' },
  { stem: 'other', label: '⚡ Guitar & keys' },
]

const AUDIO_FILE = /\.(wav|mp3|flac|m4a|aac|ogg|webm|mp4|mov)$/i
export const ACCEPTED_FILES = '.wav,.mp3,.flac,.m4a,.aac,.ogg,.webm,.mp4,.mov,audio/*,video/mp4,video/quicktime'

export function acceptsFile(file: { name: string; type: string }): boolean {
  return AUDIO_FILE.test(file.name) || file.type.startsWith('audio/')
}

/** A setlist entry for a split song, with the parts you play muted and the tempo and key if known. */
export function entryFor(project: Pick<Project, 'id' | 'title'>, mine: StemName[], found: { bpm?: number | null; key?: string | null } = {}, now = Date.now()): SetlistEntry {
  const entry = makeEntry(project.id, project.title, now)
  const controls = defaultControls()
  for (const stem of mine) controls[stem] = { ...controls[stem], muted: true }
  return {
    ...entry,
    controls,
    bpm: found.bpm && found.bpm > 30 && found.bpm < 300 ? Math.round(found.bpm) : entry.bpm,
    keyLabel: found.key ?? entry.keyLabel,
  }
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Splits a song already on the server (starting the job if needed) and waits for the parts. */
export async function splitAndWait(projectId: string, api: ImportApi, onStage: (stage: ImportStage) => void, isCancelled: () => boolean = () => false, pollMs = 3000): Promise<boolean> {
  let job = await api.status(projectId)
  if (!job || job.status === 'failed' || job.status === 'interrupted') job = await api.start(projectId)
  while (!isCancelled()) {
    if (job?.status === 'completed') return true
    if (job?.status === 'failed' || job?.status === 'interrupted') {
      onStage({ step: 'error', message: job.error_message ?? 'Splitting the song failed.' })
      return false
    }
    onStage({ step: 'splitting', detail: job?.stage || 'Waiting to start', percent: job?.progress ?? undefined })
    await wait(pollMs)
    job = await api.status(projectId)
  }
  return false
}

export async function importForLive(file: File, mine: StemName[], api: ImportApi, onStage: (stage: ImportStage) => void, isCancelled: () => boolean = () => false, pollMs = 3000): Promise<SetlistEntry | undefined> {
  try {
    if (!acceptsFile(file)) {
      onStage({ step: 'error', message: 'That file type isn\'t supported. Try WAV, MP3, FLAC, M4A, OGG, WebM, MP4 or MOV.' })
      return undefined
    }
    onStage({ step: 'uploading', percent: 0 })
    const project = await api.upload(file, (percent) => onStage({ step: 'uploading', percent }))
    const split = await splitAndWait(project.id, api, onStage, isCancelled, pollMs)
    if (!split) return undefined
    let found: { bpm?: number | null; key?: string | null } = {}
    if (api.analyze) {
      onStage({ step: 'splitting', detail: 'Finding the tempo and key' })
      found = await api.analyze(project.id).catch(() => ({}))
    }
    const entry = entryFor(project, mine, found)
    onStage({ step: 'done', entry })
    return entry
  } catch (reason) {
    onStage({ step: 'error', message: reason instanceof Error ? reason.message : 'The song could not be imported.' })
    return undefined
  }
}
