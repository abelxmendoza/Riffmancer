import { STEM_NAMES, type StemControls } from '../audio/SharedStemTransport'
import type { StemName } from '../types'

/**
 * Live Mode setlist logic. Pure data and math — no audio code — so the rehearsal
 * rules (what plays next, when a loop wraps, how a count-in is spaced) are unit
 * tested without a browser. The audio side lives in live/engine/.
 *
 * A setlist entry points at a Stem Lab project whose separation completed.
 * Per-song settings (which stem Abel plays, so it stays muted; tempo for the
 * click and count-in; a drill loop) travel with the entry and persist locally.
 */

export interface LoopRegion {
  on: boolean
  /** Seconds into the song. */
  start: number
  end: number
}

export interface SetlistEntry {
  /** Unique per setlist slot, so the same song can appear twice. */
  id: string
  projectId: string
  title: string
  /** User-set tempo for count-in/click. Stem Lab does not detect tempo yet, so this is Abel's number, never presented as detected. */
  bpm: number
  /** Optional key label Abel typed (e.g. "A minor"), shown big. Not detected. */
  keyLabel: string
  controls: StemControls
  loop: LoopRegion
  /** Count-in beats before playback starts (0 = none, 4 = one bar of 4/4). */
  countInBeats: number
  click: boolean
}

export interface Setlist {
  entries: SetlistEntry[]
  /** Index of the song on stage. */
  current: number
}

export const EMPTY_SETLIST: Setlist = { entries: [], current: 0 }
export const DEFAULT_BPM = 120
export const MIN_BPM = 40
export const MAX_BPM = 240
export const MAX_COUNT_IN_BEATS = 16

export function defaultControls(): StemControls {
  return {
    vocals: { muted: false, soloed: false, volume: 1 },
    drums: { muted: false, soloed: false, volume: 1 },
    bass: { muted: false, soloed: false, volume: 1 },
    other: { muted: false, soloed: false, volume: 1 },
  }
}

let entryCounter = 0
export function makeEntry(projectId: string, title: string, now = Date.now()): SetlistEntry {
  entryCounter += 1
  return {
    id: `${projectId}-${now}-${entryCounter}`,
    projectId,
    title,
    bpm: DEFAULT_BPM,
    keyLabel: '',
    controls: defaultControls(),
    loop: { on: false, start: 0, end: 0 },
    countInBeats: 4,
    click: false,
  }
}

export function clampBpm(bpm: number): number {
  if (!Number.isFinite(bpm)) return DEFAULT_BPM
  return Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(bpm)))
}

export function addEntry(setlist: Setlist, entry: SetlistEntry): Setlist {
  return { entries: [...setlist.entries, entry], current: setlist.entries.length === 0 ? 0 : setlist.current }
}

export function removeEntry(setlist: Setlist, id: string): Setlist {
  const index = setlist.entries.findIndex((entry) => entry.id === id)
  if (index < 0) return setlist
  const entries = setlist.entries.filter((entry) => entry.id !== id)
  const current = entries.length === 0 ? 0 : Math.min(setlist.current > index ? setlist.current - 1 : setlist.current, entries.length - 1)
  return { entries, current }
}

export function moveEntry(setlist: Setlist, id: string, delta: -1 | 1): Setlist {
  const index = setlist.entries.findIndex((entry) => entry.id === id)
  const target = index + delta
  if (index < 0 || target < 0 || target >= setlist.entries.length) return setlist
  const entries = [...setlist.entries]
  ;[entries[index], entries[target]] = [entries[target], entries[index]]
  const current = setlist.current === index ? target : setlist.current === target ? index : setlist.current
  return { entries, current }
}

export function updateEntry(setlist: Setlist, id: string, patch: Partial<SetlistEntry>): Setlist {
  return {
    ...setlist,
    entries: setlist.entries.map((entry) => (entry.id === id ? { ...entry, ...patch, id: entry.id, projectId: entry.projectId } : entry)),
  }
}

export function currentEntry(setlist: Setlist): SetlistEntry | undefined {
  return setlist.entries[setlist.current]
}

export function nextEntry(setlist: Setlist): SetlistEntry | undefined {
  return setlist.entries[setlist.current + 1]
}

/** Advances to the next song. Returns undefined when the set is over (no wrap: a gig ends). */
export function advance(setlist: Setlist): Setlist | undefined {
  return setlist.current + 1 < setlist.entries.length ? { ...setlist, current: setlist.current + 1 } : undefined
}

export function goBack(setlist: Setlist): Setlist {
  return { ...setlist, current: Math.max(0, setlist.current - 1) }
}

export function goTo(setlist: Setlist, index: number): Setlist {
  if (index < 0 || index >= setlist.entries.length) return setlist
  return { ...setlist, current: index }
}

/** Seconds per beat at a tempo. */
export function beatSeconds(bpm: number): number {
  return 60 / clampBpm(bpm)
}

/**
 * Count-in plan: click times (seconds from "now") and when the song itself starts.
 * The first click of each bar of 4 is accented. Zero beats means start immediately.
 */
export function countInPlan(beats: number, bpm: number): { clicks: { at: number; accent: boolean }[]; songStartsAt: number } {
  const count = Math.min(MAX_COUNT_IN_BEATS, Math.max(0, Math.floor(beats) || 0))
  const beat = beatSeconds(bpm)
  const clicks = Array.from({ length: count }, (_, index) => ({ at: index * beat, accent: index % 4 === 0 }))
  return { clicks, songStartsAt: count * beat }
}

/**
 * Click-track beat times (song-position seconds) inside a scheduling window.
 * Beats land on whole beats from song start; the downbeat of each 4-beat bar accents.
 * The engine calls this repeatedly with a lookahead window.
 */
export function clickBeatsInWindow(fromPosition: number, toPosition: number, bpm: number): { at: number; accent: boolean }[] {
  if (toPosition <= fromPosition) return []
  const beat = beatSeconds(bpm)
  const first = Math.max(0, Math.ceil(fromPosition / beat - 1e-9))
  const beats: { at: number; accent: boolean }[] = []
  for (let index = first; index * beat < toPosition; index += 1) {
    beats.push({ at: index * beat, accent: index % 4 === 0 })
  }
  return beats
}

/** A loop is usable only when it has positive length inside the song. */
export function loopIsValid(loop: LoopRegion, duration: number): boolean {
  return loop.on && loop.end > loop.start && loop.start >= 0 && (duration <= 0 || loop.start < duration)
}

/** Where playback should jump when it reaches the loop end, or undefined to keep playing. */
export function loopJumpTarget(position: number, loop: LoopRegion, duration: number): number | undefined {
  if (!loopIsValid(loop, duration)) return undefined
  return position >= loop.end ? Math.min(loop.start, Math.max(0, duration - 0.05)) : undefined
}

/** Normalizes a loop the user set with A/B buttons or number inputs. */
export function normalizeLoop(loop: LoopRegion, duration: number): LoopRegion {
  const clamp = (value: number) => Math.min(duration > 0 ? duration : Number.MAX_SAFE_INTEGER, Math.max(0, Number.isFinite(value) ? value : 0))
  let start = clamp(loop.start)
  let end = clamp(loop.end)
  if (end < start) [start, end] = [end, start]
  return { on: loop.on && end > start, start, end }
}

/** The stem Abel is playing himself: the muted one, for the big display. */
export function mutedStems(entry: SetlistEntry): StemName[] {
  return STEM_NAMES.filter((name) => entry.controls[name].muted)
}

const STORAGE_KEY = 'riffmancer.live.setlist'

function isStemControls(value: unknown): value is StemControls {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Record<string, unknown>
  return STEM_NAMES.every((name) => {
    const control = candidate[name] as { muted?: unknown; soloed?: unknown; volume?: unknown } | undefined
    return Boolean(control) && typeof control?.muted === 'boolean' && typeof control?.soloed === 'boolean' && typeof control?.volume === 'number'
  })
}

function isEntry(value: unknown): value is SetlistEntry {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Partial<SetlistEntry>
  return typeof candidate.id === 'string'
    && typeof candidate.projectId === 'string'
    && typeof candidate.title === 'string'
    && typeof candidate.bpm === 'number'
    && isStemControls(candidate.controls)
    && Boolean(candidate.loop) && typeof candidate.loop?.start === 'number' && typeof candidate.loop?.end === 'number'
}

export function loadSetlist(storage: Pick<Storage, 'getItem'> | undefined = safeStorage()): Setlist {
  try {
    const raw = storage?.getItem(STORAGE_KEY)
    if (!raw) return EMPTY_SETLIST
    const parsed = JSON.parse(raw) as Partial<Setlist>
    const entries = Array.isArray(parsed.entries) ? parsed.entries.filter(isEntry).map((entry) => ({
      ...entry,
      bpm: clampBpm(entry.bpm),
      keyLabel: typeof entry.keyLabel === 'string' ? entry.keyLabel : '',
      countInBeats: Math.min(MAX_COUNT_IN_BEATS, Math.max(0, Math.floor(entry.countInBeats) || 0)),
      click: Boolean(entry.click),
      loop: { on: Boolean(entry.loop.on), start: entry.loop.start, end: entry.loop.end },
    })) : []
    const current = typeof parsed.current === 'number' ? Math.max(0, Math.min(Math.max(0, entries.length - 1), parsed.current)) : 0
    return { entries, current }
  } catch {
    return EMPTY_SETLIST
  }
}

export function saveSetlist(setlist: Setlist, storage: Pick<Storage, 'setItem'> | undefined = safeStorage()) {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(setlist))
  } catch {
    // Storage full or blocked: the setlist still works, it just won't survive a reload.
  }
}

function safeStorage(): Storage | undefined {
  try {
    return typeof window === 'undefined' ? undefined : window.localStorage
  } catch {
    return undefined
  }
}
