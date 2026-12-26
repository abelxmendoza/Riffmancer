import { createStore, del, get, keys, set, type UseStore } from 'idb-keyval'
import type { DrumHit } from './drums'
import { lowTuning } from './lowTuning'
import type { TimedNote } from './parts'

/** The song a band is learning, kept in this browser: its stems as they came, and the parts read from them. */
export interface RehearsalSong {
  id: string
  title: string
  bpm?: number
  root?: number
  scale?: string
  /** Semitones from the key of `files`. */
  key?: number
  lines: { text: string; section: string }[]
  times: number[]
  files: File[]
}

export interface SavedPart { notes?: TimedNote[]; hits?: DrumHit[]; tuning?: string; edited?: boolean; /** Its octaves were checked against the sound (parts.ts, checkOctaves). */ octaves?: boolean; /** Its notes were lined up with what was really struck (attacks.ts). */ struck?: boolean }
export interface SavedGrid { beats: number[]; downbeat: number; /** Bar 1 was put there by hand, so no estimate may move it. */ moved?: boolean; bpm?: number; root?: number; scale?: string }

let store: UseStore | undefined
function db(): UseStore | undefined {
  if (typeof indexedDB === 'undefined') return undefined
  store ??= createStore('riffmancer-rehearsal', 'files')
  return store
}

/** Tells two songs apart by their sound, not their name: a few slices of every file. */
export async function songId(files: readonly File[]): Promise<string> {
  const ids = await Promise.all(files.map(async (file) => {
    let hash = 2166136261
    for (let slice = 0; slice < 16; slice++) {
      const from = Math.floor((file.size * slice) / 16)
      for (const byte of new Uint8Array(await file.slice(from, from + 8192).arrayBuffer())) hash = Math.imul(hash ^ byte, 16777619)
    }
    return `${file.size}.${(hash >>> 0).toString(36)}`
  }))
  return ids.sort().join('-')
}

/** Parts read from a song wait under its own name while another one is being learned. */
const KEPT = 'kept:'
async function putAway(id: string, target: UseStore) {
  for (const key of await keys(target)) {
    if (typeof key !== 'string' || key === 'song' || key.startsWith(KEPT)) continue
    await set(`${KEPT}${id}|${key}`, await get(key, target), target)
    await del(key, target)
  }
}
async function bringBack(id: string, target: UseStore) {
  const mine = `${KEPT}${id}|`
  for (const key of await keys(target)) {
    if (typeof key !== 'string' || !key.startsWith(mine)) continue
    await set(key.slice(mine.length), await get(key, target), target)
    await del(key, target)
  }
}
/** In a new key the beats stay put and every note moves by the same amount, so nothing has to be read again. */
async function fromOriginal(base: string, key: number, target: UseStore) {
  const mine = `${KEPT}${base}|`
  for (const stored of await keys(target)) {
    if (typeof stored !== 'string' || !stored.startsWith(mine)) continue
    const name = stored.slice(mine.length)
    if (name === 'grid') {
      const grid = await get<SavedGrid>(stored, target)
      if (grid) await set('grid', { ...grid, ...(grid.root !== undefined && { root: (grid.root + key + 12) % 12 }) }, target)
    } else if (name.startsWith('part:')) {
      const part = await get<SavedPart>(stored, target)
      if (part) await set(name, movePart(part, name.slice(5), key), target)
    }
  }
}

/** A part in another key. Strings chosen by hand belong to the old fingering, and a low part may need a lower tuning. */
export function movePart(part: SavedPart, name: string, key: number): SavedPart {
  if (!part.notes) return part
  const notes = part.notes.map(({ string: _string, pinned: _pinned, ...note }) => ({ ...note, midi: note.midi + key }))
  const kind = name === 'Bass' ? 'bass' : name === 'Guitar' ? 'guitar' : undefined
  return { ...part, notes, ...(kind && notes.length > 0 && { tuning: lowTuning(notes, kind) }) }
}

/** For a song that's being deleted. */
export async function forgetRehearsal(id: string): Promise<void> {
  const target = db()
  if (target) for (const key of await keys(target)) if (typeof key === 'string' && key.startsWith(`${KEPT}${id}|`)) await del(key, target)
}

/** Makes this the song being learned. Parts already read from any song are kept for when it comes back. */
export async function saveRehearsal(song: Omit<RehearsalSong, 'id'>): Promise<RehearsalSong> {
  const target = db()
  const base = await songId(song.files)
  const next = { ...song, id: song.key ? `${base}~${song.key}` : base }
  if (!target) return next
  const before = await get<RehearsalSong>('song', target).catch(() => undefined)
  if (before && before.id !== next.id) await putAway(before.id, target)
  await set('song', next, target)
  if (before?.id !== next.id) await bringBack(next.id, target)
  if (song.key && !(await get('grid', target))) await fromOriginal(base, song.key, target)
  return next
}

export async function loadRehearsal(): Promise<RehearsalSong | undefined> {
  const target = db()
  return target ? get<RehearsalSong>('song', target).catch(() => undefined) : undefined
}

export async function savePart(name: string, part: SavedPart): Promise<void> { const target = db(); if (target) await set(`part:${name}`, part, target) }
export async function loadPart(name: string): Promise<SavedPart | undefined> { const target = db(); return target ? get<SavedPart>(`part:${name}`, target) : undefined }
export async function saveGrid(grid: SavedGrid): Promise<void> { const target = db(); if (target) await set('grid', grid, target) }
export async function loadGrid(): Promise<SavedGrid | undefined> { const target = db(); return target ? get<SavedGrid>('grid', target) : undefined }
