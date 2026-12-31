import { createStore, del, get, set, type UseStore } from 'idb-keyval'
import { listSavedSongs, mergeSavedSongs, readSongFile, songFile, type SavedSong } from '../song/savedSongs'
import { audioIdsIn, migrateProject, type StudioProject } from '../studio/project'
import { keepIncoming, listSnapshots, loadAudio, saveAudio, storedAudioIds } from '../studio/storage'
import { packAudio, unpackAudio } from './audioFile'
import { plan, type SyncResult } from './cloud'

/**
 * Your songs in a folder on this computer (Chrome and Edge: the File System Access API). You pick the
 * folder once; after that every saved song, Studio song and recording is written there as plain files,
 * and anything in the folder that this browser doesn't have is brought in. Clearing the browser
 * doesn't touch the folder, and another browser on the same computer can use the same folder.
 *
 *   songs/<id>.riffsong     a Create song
 *   studio/<id>.json        a Studio song (its takes point at audio ids)
 *   audio/<audio id>        a recording or imported file (account/audioFile.ts)
 */

interface PickerWindow { showDirectoryPicker?: (options?: { id?: string; mode?: 'read' | 'readwrite'; startIn?: string }) => Promise<FileSystemDirectoryHandle> }
type Permissioned = FileSystemDirectoryHandle & {
  queryPermission?: (options: { mode: 'readwrite' }) => Promise<PermissionState>
  requestPermission?: (options: { mode: 'readwrite' }) => Promise<PermissionState>
}

export const foldersWork = () => typeof window !== 'undefined' && typeof (window as PickerWindow).showDirectoryPicker === 'function'

let store: UseStore | undefined
const db = () => (store ??= createStore('riffmancer-folder', 'handles'))
const HANDLE = 'folder'
const SEEN = 'riffmancer.folder.seen'

export async function savedFolder(): Promise<FileSystemDirectoryHandle | undefined> {
  if (!foldersWork()) return undefined
  return get<FileSystemDirectoryHandle>(HANDLE, db()).catch(() => undefined)
}

/** 'granted': ready. 'prompt': the browser wants a click before it lets the site back in. */
export async function folderAccess(handle: FileSystemDirectoryHandle, ask = false): Promise<PermissionState> {
  const folder = handle as Permissioned
  const state = (await folder.queryPermission?.({ mode: 'readwrite' })) ?? 'granted'
  if (state === 'granted' || !ask) return state
  return (await folder.requestPermission?.({ mode: 'readwrite' })) ?? 'denied'
}

/** Asks you for a folder (needs a click). */
export async function pickFolder(): Promise<FileSystemDirectoryHandle> {
  const picker = (window as PickerWindow).showDirectoryPicker
  if (!picker) throw new Error('This browser can’t save to a folder. Chrome and Edge can.')
  const handle = await picker({ id: 'riffmancer-songs', mode: 'readwrite', startIn: 'documents' })
  await set(HANDLE, handle, db())
  localStorage.removeItem(SEEN)
  return handle
}

export async function forgetFolder(): Promise<void> {
  await del(HANDLE, db())
  localStorage.removeItem(SEEN)
}

function readSeen(): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(SEEN) ?? '{}') as Record<string, number> } catch { return {} }
}
function writeSeen(seen: Record<string, number>) {
  try { localStorage.setItem(SEEN, JSON.stringify(seen)) } catch { /* only costs a re-check */ }
}

async function entries(folder: FileSystemDirectoryHandle): Promise<Map<string, FileSystemFileHandle>> {
  const found = new Map<string, FileSystemFileHandle>()
  for await (const [name, entry] of (folder as unknown as { entries: () => AsyncIterable<[string, FileSystemHandle]> }).entries()) {
    if (entry.kind === 'file') found.set(name, entry as FileSystemFileHandle)
  }
  return found
}
async function write(folder: FileSystemDirectoryHandle, name: string, blob: Blob) {
  const file = await folder.getFileHandle(name, { create: true })
  const stream = await file.createWritable()
  await stream.write(blob)
  await stream.close()
}
const safe = (id: string) => id.replace(/[^\w.-]+/g, '_')

/** Two-way: this browser's songs into the folder, and the folder's songs into this browser. */
export async function syncFolder(root: FileSystemDirectoryHandle): Promise<SyncResult> {
  const [songsDir, studioDir, audioDir] = await Promise.all(['songs', 'studio', 'audio'].map((name) => root.getDirectoryHandle(name, { create: true })))
  const [songFiles, studioFiles, audioFiles] = await Promise.all([entries(songsDir), entries(studioDir), entries(audioDir)])
  const result: SyncResult = { sent: 0, received: 0, audioSent: 0, audioReceived: 0 }
  const seen = readSeen()

  // What the folder holds. Files are small JSON, so reading them all is quick.
  const folderSongs = new Map<string, SavedSong>()
  for (const [name, handle] of songFiles) {
    if (!name.endsWith('.riffsong')) continue
    try { const saved = readSongFile(await (await handle.getFile()).text()); folderSongs.set(saved.id, saved) } catch { /* someone else's file */ }
  }
  const folderStudios = new Map<string, StudioProject>()
  for (const [name, handle] of studioFiles) {
    if (!name.endsWith('.json')) continue
    try { const project = migrateProject(JSON.parse(await (await handle.getFile()).text())); if (project) folderStudios.set(project.id, project) } catch { /* skip */ }
  }

  const songs = listSavedSongs()
  const studios = await listSnapshots()
  const { up, down } = plan(
    [...songs.map((song) => ({ kind: 'song' as const, id: song.id, at: song.savedAt })), ...studios.map((project) => ({ kind: 'studio' as const, id: project.id, at: project.updatedAt }))],
    [...[...folderSongs.values()].map((song) => ({ kind: 'song' as const, id: song.id, at: song.savedAt })), ...[...folderStudios.values()].map((project) => ({ kind: 'studio' as const, id: project.id, at: project.updatedAt }))],
    seen,
  )

  for (const item of up) {
    if (item.kind === 'song') {
      const song = songs.find((candidate) => candidate.id === item.id)
      if (!song) continue
      await write(songsDir, `${safe(song.id)}.riffsong`, songFile(song))
    } else {
      const project = studios.find((candidate) => candidate.id === item.id)
      if (!project) continue
      for (const id of audioIdsIn(project)) {
        if (audioFiles.has(safe(id))) continue
        const audio = await loadAudio(id)
        if (!audio) continue
        await write(audioDir, safe(id), packAudio(audio).blob)
        audioFiles.set(safe(id), await audioDir.getFileHandle(safe(id)))
        result.audioSent++
      }
      await write(studioDir, `${safe(project.id)}.json`, new Blob([JSON.stringify(project)], { type: 'application/json' }))
    }
    seen[`${item.kind}:${item.id}`] = item.at
    result.sent++
  }

  const incoming: SavedSong[] = []
  for (const item of down) {
    if (item.kind === 'song') {
      const song = folderSongs.get(item.id)
      if (song) incoming.push(song)
    } else {
      const project = folderStudios.get(item.id)
      if (!project) continue
      const here = await storedAudioIds()
      for (const id of audioIdsIn(project)) {
        if (here.has(id)) continue
        const handle = audioFiles.get(safe(id))
        if (!handle) continue
        // Imported files lose their name in the folder; the project still knows what they are.
        await saveAudio(id, await unpackAudio(await handle.getFile(), id))
        result.audioReceived++
      }
      await keepIncoming(project)
    }
    seen[`${item.kind}:${item.id}`] = item.at
    result.received++
  }
  if (incoming.length) mergeSavedSongs(incoming)
  // A recording that wasn't in the folder before (another browser was still writing it) comes in now.
  const here = await storedAudioIds()
  for (const project of await listSnapshots()) {
    for (const id of audioIdsIn(project)) {
      const handle = audioFiles.get(safe(id))
      if (!handle || here.has(id)) continue
      here.add(id)
      await saveAudio(id, await unpackAudio(await handle.getFile(), id))
      result.audioReceived++
    }
  }
  writeSeen(seen)
  return result
}

/** Deletes a song's file from the folder (its recordings stay; other songs may use them). */
export async function forgetInFolder(root: FileSystemDirectoryHandle, kind: 'song' | 'studio', id: string): Promise<void> {
  const dir = await root.getDirectoryHandle(kind === 'song' ? 'songs' : 'studio', { create: true })
  await dir.removeEntry(`${safe(id)}${kind === 'song' ? '.riffsong' : '.json'}`).catch(() => undefined)
  const seen = readSeen()
  delete seen[`${kind}:${id}`]
  writeSeen(seen)
}
