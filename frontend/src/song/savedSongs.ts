import { commit, loadHistory, saveHistory } from './history'
import { isSongSpec, type SongSpec } from './spec'

/** A Create song kept in the Library. Saving again under the same name updates it. */
export interface SavedSong {
  id: string
  song: SongSpec
  savedAt: number
}

type Store = Pick<Storage, 'getItem' | 'setItem'>

const STORAGE_KEY = 'riffmancer.savedSongs'
export const MAX_SAVED_SONGS = 50
/** Fired on window after the saved songs change, so open screens can refresh. */
export const SAVED_SONGS_EVENT = 'riffmancer:saved-songs'

function safeStorage(): Store | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage
  } catch {
    return undefined
  }
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export function listSavedSongs(storage: Pick<Storage, 'getItem'> | undefined = safeStorage()): SavedSong[] {
  try {
    const raw = storage?.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter((item): item is SavedSong => Boolean(item) && typeof item.id === 'string' && typeof item.savedAt === 'number' && isSongSpec(item.song))
      .sort((a, b) => b.savedAt - a.savedAt)
  } catch {
    return []
  }
}

function write(songs: SavedSong[], storage: Store | undefined) {
  storage?.setItem(STORAGE_KEY, JSON.stringify(songs.slice(0, MAX_SAVED_SONGS)))
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(SAVED_SONGS_EVENT))
}

/** Puts the song in the Library. A saved song with the same name is replaced, so Save keeps one copy per song. */
export function saveSong(song: SongSpec, storage: Store | undefined = safeStorage(), now = Date.now()): { saved: SavedSong; updated: boolean } {
  const songs = listSavedSongs(storage)
  const existing = songs.find((item) => sameName(item.song.title, song.title))
  const saved: SavedSong = { id: existing?.id ?? `song-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`, song, savedAt: now }
  write([saved, ...songs.filter((item) => item !== existing)], storage)
  return { saved, updated: Boolean(existing) }
}

export function removeSavedSong(id: string, storage: Store | undefined = safeStorage()) {
  write(listSavedSongs(storage).filter((item) => item.id !== id), storage)
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(DELETED_EVENT, { detail: { kind: 'song', id } }))
}

/** Fired with { kind, id } when you delete a saved song or Studio song, so your account forgets it too. */
export const DELETED_EVENT = 'riffmancer:deleted'

/** Adds songs from your account. Where both have a song, the one saved last wins. */
export function mergeSavedSongs(incoming: readonly SavedSong[], storage: Store | undefined = safeStorage()): number {
  const songs = listSavedSongs(storage)
  let changed = 0
  for (const item of incoming) {
    if (!isSongSpec(item.song)) continue
    const index = songs.findIndex((other) => other.id === item.id)
    if (index < 0) { songs.push(item); changed++ } else if (songs[index].savedAt < item.savedAt) { songs[index] = item; changed++ }
  }
  if (changed) write(songs.sort((a, b) => b.savedAt - a.savedAt), storage)
  return changed
}

/** True when the Library already has this exact song under this name: nothing new to save. */
export function isSaved(song: SongSpec, songs: SavedSong[] = listSavedSongs()): boolean {
  const match = songs.find((item) => sameName(item.song.title, song.title))
  return Boolean(match) && JSON.stringify(match?.song) === JSON.stringify(song)
}

/** Makes a saved song the one on Create, as a new version, so undo still reaches what was there. */
export function openSavedSong(saved: SavedSong, storage: Store | undefined = safeStorage()) {
  saveHistory(commit(loadHistory(storage), saved.song, `opened "${saved.song.title}" from the Library`), storage)
}

/** "save the song", "save it to my library", "add this to the library". */
export const SAVE_SONG = /^\s*(?:please\s+)?save\s+(?:the\s+|this\s+|my\s+)?(?:song|it|track|beat)\b|\b(?:save|add|put)\s+(?:it|this|the song|this song)\s+(?:to|in|into)\s+(?:the\s+|my\s+)?library\b/i

/** A Create song as a file you can keep or move to another computer: `<title>.riffsong`. */
export const SONG_FILE_TYPE = 'riffmancer-song'
export function songFile(saved: SavedSong): Blob {
  return new Blob([JSON.stringify({ type: SONG_FILE_TYPE, version: 1, saved }, null, 1)], { type: 'application/json' })
}
/** Reads a song file back. Throws with a plain reason when it isn't one. */
export function readSongFile(text: string): SavedSong {
  let parsed: { type?: string; saved?: SavedSong }
  try { parsed = JSON.parse(text) } catch { throw new Error('That isn’t a Riffmancer song file.') }
  const saved = parsed?.saved
  if (parsed?.type !== SONG_FILE_TYPE || !saved || typeof saved.id !== 'string' || !isSongSpec(saved.song)) throw new Error('That isn’t a Riffmancer song file.')
  return { id: saved.id, song: saved.song, savedAt: typeof saved.savedAt === 'number' ? saved.savedAt : Date.now() }
}
