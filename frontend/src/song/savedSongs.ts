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
