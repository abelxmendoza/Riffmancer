import { createStore, del, get, keys, set, type UseStore } from 'idb-keyval'
import type { DrumHit } from './drums'
import type { TimedNote } from './parts'

/** The song a band is learning, kept in this browser: its stems as they came, and the parts read from them. */
export interface RehearsalSong {
  id: string
  title: string
  bpm?: number
  root?: number
  scale?: string
  lines: { text: string; section: string }[]
  times: number[]
  files: File[]
}

export interface SavedPart { notes?: TimedNote[]; hits?: DrumHit[]; tuning?: string; edited?: boolean }
export interface SavedGrid { beats: number[]; downbeat: number; bpm?: number; root?: number; scale?: string }

let store: UseStore | undefined
function db(): UseStore | undefined {
  if (typeof indexedDB === 'undefined') return undefined
  store ??= createStore('riffmancer-rehearsal', 'files')
  return store
}

/** Replaces the song being learned. Parts read from the last one go with it. */
export async function saveRehearsal(song: Omit<RehearsalSong, 'id'>): Promise<RehearsalSong> {
  const target = db()
  const next = { ...song, id: `${song.title}:${song.files.map((file) => file.size).join('-')}` }
  if (!target) return next
  const before = await get<RehearsalSong>('song', target).catch(() => undefined)
  if (before?.id !== next.id) for (const key of await keys(target)) if (key !== 'song') await del(key, target)
  await set('song', next, target)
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
