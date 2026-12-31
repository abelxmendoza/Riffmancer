import { createStore, del, get, keys, set, update, type UseStore } from 'idb-keyval'
import { audioIdsIn, migrateProject, type StudioProject } from './project'
import type { SampleItem } from '../library/catalog'

/**
 * Storage for the Studio, in the browser's IndexedDB (via idb-keyval, Apache-2.0). Nothing is
 * uploaded from here; when you're signed in, account/cloud.ts copies kept songs to your account. Imported files are stored exactly as imported; recorded takes are stored as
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

/** Something worth keeping: a song or a recording, not an empty session. */
const isKept = (project: StudioProject) => project.tracks.some((track) => track.clips.length > 0)

/**
 * Saves the open session. Once it holds a song or a recording it's kept in the Library too, so opening
 * or setting up another song never replaces it.
 */
export async function saveProject(project: StudioProject): Promise<void> {
  const target = db()
  if (!target) return
  await set(PROJECT_KEY, project, target)
  if (isKept(project)) await saveSnapshot(project)
}

/** Fired on every save of a kept song, so its copies (account, songs folder) can follow. */
export const SONG_SAVED_EVENT = 'riffmancer:studio-song-saved'

/**
 * Keeps a newer copy of a song that came from your account or songs folder. When it's the open song
 * and the open copy is older, the open copy is replaced too, so opening it shows the newer one.
 */
export async function keepIncoming(project: StudioProject): Promise<void> {
  const target = db()
  if (!target) return
  const current = await loadProject()
  if (current?.id === project.id && current.updatedAt < project.updatedAt) await set(PROJECT_KEY, project, target)
  await saveSnapshot(project)
  songsChanged()
}

/** Fired when a song is added to the Library, removed or opened. */
export const SONGS_EVENT = 'riffmancer:studio-songs'
const songsChanged = () => { if (typeof window !== 'undefined') window.dispatchEvent(new Event(SONGS_EVENT)) }

/** Makes a kept song the open one, keeping whatever was open. */
export async function openSong(id: string): Promise<StudioProject | undefined> {
  const target = db()
  if (!target) return undefined
  const current = await loadProject()
  if (current && current.id !== id && isKept(current)) await saveSnapshot(current)
  const song = current?.id === id ? current : migrateProject(await get(`project:${id}`, target))
  if (!song) return undefined
  await set(PROJECT_KEY, song, target)
  songsChanged()
  return song
}

/** Suno's own files for a song, exactly as they came, so they can go back with your voice. */
export async function saveSources(projectId: string, files: readonly File[]): Promise<void> {
  const target = db()
  if (target && files.length) await set(`source:${projectId}`, [...files], target)
}
export async function loadSources(projectId: string): Promise<File[]> {
  const target = db()
  return target ? (await get<File[]>(`source:${projectId}`, target)) ?? [] : []
}

/** Deletes a kept song, with the audio nothing else uses. Never the one that's open. */
export async function removeSong(id: string): Promise<void> {
  const current = await loadProject()
  if (current?.id === id) throw new Error('That song is open.')
  await deleteSnapshot(id)
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('riffmancer:deleted', { detail: { kind: 'studio', id } }))
  // Everything still kept is counted by pruneAudio itself; the open song has to be handed in.
  if (current) await pruneAudio(current)
  songsChanged()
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

/** Which audio ids this browser holds, without reading the audio itself. */
export async function storedAudioIds(): Promise<Set<string>> {
  const target = db()
  if (!target) return new Set()
  return new Set((await keys(target)).flatMap((key) => (typeof key === 'string' && key.startsWith('audio:') ? [key.slice(6)] : [])))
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
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(SONG_SAVED_EVENT))
  let isNew = false
  await update<string[]>(SNAPSHOTS_KEY, (ids = []) => { isNew = !ids.includes(project.id); return isNew ? [project.id, ...ids] : ids }, target)
  if (!isNew) return
  // Asks the browser not to clear songs when the disk runs low. It decides by itself, without a question in most.
  void navigator.storage?.persist?.().catch(() => undefined)
  songsChanged()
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
  await del(`source:${id}`, target)
  await update<string[]>(SNAPSHOTS_KEY, (ids = []) => ids.filter((item) => item !== id), target)
}
