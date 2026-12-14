import { createStore, del, get, keys, set, type UseStore } from 'idb-keyval'
import { audioIdsIn, migrateProject, type StudioProject } from './project'
import type { SampleItem } from '../library/catalog'

/**
 * Local-only storage for the Studio, in the browser's IndexedDB (via idb-keyval, Apache-2.0).
 * Nothing is uploaded. Imported files are stored exactly as imported; recorded takes are stored as
 * raw samples.
 */
export type StoredAudio =
  | { kind: 'file'; name: string; blob: Blob }
  | { kind: 'pcm'; sampleRate: number; channels: Float32Array[] }

const PROJECT_KEY = 'project:current'
const INBOX_KEY = 'inbox'

let store: UseStore | undefined
function db(): UseStore | undefined {
  if (typeof indexedDB === 'undefined') return undefined
  store ??= createStore('riffmancer-studio', 'files')
  return store
}

export async function saveProject(project: StudioProject): Promise<void> {
  const target = db()
  if (target) await set(PROJECT_KEY, project, target)
}

export async function loadProject(): Promise<StudioProject | undefined> {
  const target = db()
  if (!target) return undefined
  try {
    return migrateProject(await get(PROJECT_KEY, target))
  } catch {
    return undefined
  }
}

export async function saveAudio(id: string, audio: StoredAudio): Promise<void> {
  const target = db()
  if (target) await set(`audio:${id}`, audio, target)
}

export async function loadAudio(id: string): Promise<StoredAudio | undefined> {
  const target = db()
  return target ? get<StoredAudio>(`audio:${id}`, target) : undefined
}

/** Deletes stored audio the project no longer uses (deleted takes and tracks). */
export async function pruneAudio(project: StudioProject): Promise<number> {
  const target = db()
  if (!target) return 0
  const used = audioIdsIn(project)
  for (const sample of await listSamples()) used.add(sample.id)
  for (const snapshot of await listSnapshots()) for (const id of audioIdsIn(snapshot)) used.add(id)
  let removed = 0
  for (const key of await keys(target)) {
    if (typeof key === 'string' && key.startsWith('audio:') && !used.has(key.slice(6))) {
      await del(key, target)
      removed++
    }
  }
  return removed
}

/** A bounce handed over from another screen (the Beat Maker's "Send to Studio"). */
export async function sendToStudio(name: string, blob: Blob): Promise<void> {
  const target = db()
  if (!target) throw new Error('This browser has no local storage for the Studio.')
  const inbox = (await get<{ name: string; blob: Blob }[]>(INBOX_KEY, target)) ?? []
  await set(INBOX_KEY, [...inbox, { name, blob }], target)
}

export async function takeInbox(): Promise<{ name: string; blob: Blob }[]> {
  const target = db()
  if (!target) return []
  const inbox = (await get<{ name: string; blob: Blob }[]>(INBOX_KEY, target)) ?? []
  if (inbox.length) await del(INBOX_KEY, target)
  return inbox
}

const SAMPLES_KEY = 'samples:index'
const SNAPSHOTS_KEY = 'projects:index'

/** User-imported samples: metadata index + audio blobs, local only. */
export async function listSamples(): Promise<SampleItem[]> {
  const target = db()
  if (!target) return []
  return (await get<SampleItem[]>(SAMPLES_KEY, target)) ?? []
}

export async function addSample(sample: SampleItem, blob: Blob): Promise<void> {
  const target = db()
  if (!target) throw new Error('This browser has no local storage.')
  await set(`audio:${sample.id}`, { kind: 'file', name: sample.name, blob } satisfies StoredAudio, target)
  const samples = await listSamples()
  await set(SAMPLES_KEY, [sample, ...samples.filter((item) => item.id !== sample.id)], target)
}

export async function deleteSample(id: string): Promise<void> {
  const target = db()
  if (!target) return
  await del(`audio:${id}`, target)
  await set(SAMPLES_KEY, (await listSamples()).filter((item) => item.id !== id), target)
}

/** Saved Studio project snapshots for the Library (the live project stays at project:current). */
export async function saveSnapshot(project: StudioProject): Promise<void> {
  const target = db()
  if (!target) throw new Error('This browser has no local storage.')
  await set(`project:${project.id}`, project, target)
  const ids = (await get<string[]>(SNAPSHOTS_KEY, target)) ?? []
  await set(SNAPSHOTS_KEY, [project.id, ...ids.filter((id) => id !== project.id)], target)
}

export async function listSnapshots(): Promise<StudioProject[]> {
  const target = db()
  if (!target) return []
  const ids = (await get<string[]>(SNAPSHOTS_KEY, target)) ?? []
  const projects: StudioProject[] = []
  for (const id of ids) {
    const project = migrateProject(await get(`project:${id}`, target))
    if (project) projects.push(project)
  }
  return projects
}

export async function deleteSnapshot(id: string): Promise<void> {
  const target = db()
  if (!target) return
  await del(`project:${id}`, target)
  const ids = (await get<string[]>(SNAPSHOTS_KEY, target)) ?? []
  await set(SNAPSHOTS_KEY, ids.filter((item) => item !== id), target)
}
