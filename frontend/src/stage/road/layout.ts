import { DRUMS, type DrumHit } from '../../rehearse/drums'
import type { FretNote, TimedNote } from '../../rehearse/parts'
import { NOTE_NAMES } from '../../beatmaker/theory'

/** Where everything sits on the road, worked out before anything is drawn. Across is x; time runs away from you. */
export interface RoadNote { x: number; width: number; start: number; end: number; label: string; /** Which note of the part it is. */ index: number }
/** Everything struck together: one bar across the lanes it uses. A kick drum is only this. */
export interface RoadStrum { x: number; width: number; time: number; kick?: boolean; index: number }
export interface RoadKey { x: number; width: number; black: boolean; midi: number; label: string }
export interface RoadPlan { width: number; lanes: { x: number; width: number; label: string }[]; notes: RoadNote[]; strums: RoadStrum[]; keys: RoadKey[] }

export const ROAD = 7.2
const black = (midi: number) => [1, 3, 6, 8, 10].includes(((midi % 12) + 12) % 12)

/** Lanes side by side, as wide as the road allows. */
function lanesOf(labels: string[], width: number) {
  const each = width / labels.length
  return labels.map((label, lane) => ({ x: (lane - (labels.length - 1) / 2) * each, width: each, label }))
}

/** Strings, lowest on the left as you look down at your own neck. */
export function stringRoad(notes: readonly FretNote[], strings: readonly number[]): RoadPlan {
  const lanes = lanesOf(strings.map((open) => NOTE_NAMES[open % 12]), ROAD * Math.min(1, 0.4 + strings.length * 0.1))
  const strums: RoadStrum[] = []
  // The same string again cuts the note before it short.
  const next = new Map<number, number>()
  const placed = new Array<RoadNote>(notes.length)
  for (let index = notes.length - 1; index >= 0; index--) {
    const note = notes[index], lane = lanes[note.string]
    placed[index] = { x: lane.x, width: lane.width, start: note.start, end: Math.max(note.start + 0.04, Math.min(note.end, (next.get(note.string) ?? Infinity) - 0.03)), label: String(note.fret), index }
    next.set(note.string, note.start)
  }
  for (let from = 0; from < placed.length;) {
    let to = from + 1
    while (to < placed.length && placed[to].start - placed[from].start < 0.03) to++
    if (to - from > 1) {
      const xs = placed.slice(from, to).map((note) => note.x)
      strums.push({ x: (Math.min(...xs) + Math.max(...xs)) / 2, width: Math.max(...xs) - Math.min(...xs), time: placed[from].start, index: from })
    }
    from = to
  }
  return { width: lanes.reduce((sum, lane) => sum + lane.width, 0), lanes, notes: placed, strums, keys: [] }
}

/** Hands get lanes. The kick runs right across, because your foot plays it. */
export function drumRoad(hits: readonly DrumHit[]): RoadPlan {
  const hands = DRUMS.filter((drum) => drum.id !== 'kick'), width = ROAD * 0.72
  const lanes = lanesOf(hands.map((drum) => drum.label), width)
  const notes: RoadNote[] = [], strums: RoadStrum[] = []
  hits.forEach((hit, index) => {
    const lane = lanes[hands.findIndex((drum) => drum.id === hit.drum)]
    if (lane) notes.push({ x: lane.x, width: lane.width, start: hit.time, end: hit.time + 0.04, label: lane.label, index })
    else strums.push({ x: 0, width, time: hit.time, kick: true, index })
  })
  return { width, lanes, notes, strums, keys: [] }
}

/** A piano across the front, from the C below the lowest note to the B above the highest. */
export function keyRoad(notes: readonly TimedNote[]): RoadPlan {
  const pitches = notes.map((note) => note.midi)
  let low = Math.floor(Math.min(...pitches, 60) / 12) * 12, high = Math.ceil((Math.max(...pitches, 60) + 1) / 12) * 12 - 1
  if (!pitches.length) { low = 48; high = 71 }
  while (high - low < 23) { if (low > 36) low -= 12; else high += 12 }
  const whites = Array.from({ length: high - low + 1 }, (_, i) => low + i).filter((midi) => !black(midi))
  const width = ROAD * Math.min(1.5, Math.max(1, whites.length / 18)), each = width / whites.length
  const place = (midi: number) => {
    const below = whites.filter((white) => white <= midi).length
    return black(midi) ? -width / 2 + below * each : -width / 2 + (below - 0.5) * each
  }
  const keys = Array.from({ length: high - low + 1 }, (_, i) => low + i).map((midi) => ({ x: place(midi), width: black(midi) ? each * 0.6 : each, black: black(midi), midi, label: midi % 12 ? '' : `C${midi / 12 - 1}` }))
  return {
    width, lanes: whites.filter((midi) => midi % 12 === 0 || midi % 12 === 5).map((midi) => ({ x: place(midi), width: each, label: '' })),
    notes: notes.map((note, index) => ({ x: place(note.midi), width: black(note.midi) ? each * 0.72 : each * 0.94, start: note.start, end: Math.max(note.start + 0.05, note.end - 0.02), label: '', index })),
    strums: [], keys,
  }
}
