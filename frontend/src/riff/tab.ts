import { NOTE_NAMES } from '../beatmaker/theory.js'
import { STEPS_PER_BAR, type Riff, type RiffNote } from './notes.js'

/**
 * Guitar and bass tabs from a riff. Finds playable fingerings (Viterbi over hand positions:
 * small stretches, little jumping around, low frets and open strings when they fit), then
 * writes plain-text tab that pastes anywhere. Pure.
 */

export interface Tuning {
  id: string
  name: string
  instrument: 'guitar' | 'bass'
  /** Open strings, lowest first, as MIDI notes. */
  strings: number[]
  frets: number
}

export const TUNINGS: Tuning[] = [
  { id: 'standard', name: 'Guitar, standard (E)', instrument: 'guitar', strings: [40, 45, 50, 55, 59, 64], frets: 22 },
  { id: 'drop-d', name: 'Guitar, drop D', instrument: 'guitar', strings: [38, 45, 50, 55, 59, 64], frets: 22 },
  { id: 'eb', name: 'Guitar, half step down (E♭)', instrument: 'guitar', strings: [39, 44, 49, 54, 58, 63], frets: 22 },
  { id: 'c-sharp-standard', name: 'Guitar, C# standard', instrument: 'guitar', strings: [37, 42, 47, 52, 56, 61], frets: 24 },
  { id: 'drop-c-sharp', name: 'Guitar, drop C#', instrument: 'guitar', strings: [37, 44, 49, 54, 58, 63], frets: 24 },
  { id: 'd-standard', name: 'Guitar, D standard', instrument: 'guitar', strings: [38, 43, 48, 53, 57, 62], frets: 22 },
  { id: 'drop-c', name: 'Guitar, drop C', instrument: 'guitar', strings: [36, 43, 48, 53, 57, 62], frets: 22 },
  { id: 'c-standard', name: 'Guitar, C standard', instrument: 'guitar', strings: [36, 41, 46, 51, 55, 60], frets: 22 },
  { id: 'b-standard', name: 'Guitar, B standard', instrument: 'guitar', strings: [35, 40, 45, 50, 54, 59], frets: 24 },
  { id: 'drop-b', name: 'Guitar, drop B', instrument: 'guitar', strings: [35, 42, 47, 52, 56, 61], frets: 24 },
  { id: 'open-g', name: 'Guitar, open G', instrument: 'guitar', strings: [38, 43, 50, 55, 59, 62], frets: 22 },
  { id: 'dadgad', name: 'Guitar, DADGAD', instrument: 'guitar', strings: [38, 45, 50, 55, 57, 62], frets: 22 },
  { id: 'seven-b', name: '7-string guitar (B)', instrument: 'guitar', strings: [35, 40, 45, 50, 55, 59, 64], frets: 24 },
  { id: 'seven-drop-a', name: '7-string guitar, drop A', instrument: 'guitar', strings: [33, 40, 45, 50, 55, 59, 64], frets: 24 },
  { id: 'bass', name: 'Bass, standard (E)', instrument: 'bass', strings: [28, 33, 38, 43], frets: 20 },
  { id: 'bass-drop-d', name: 'Bass, drop D', instrument: 'bass', strings: [26, 33, 38, 43], frets: 20 },
  { id: 'bass-eb', name: 'Bass, half step down (E♭)', instrument: 'bass', strings: [27, 32, 37, 42], frets: 20 },
  { id: 'bass-five', name: '5-string bass (B)', instrument: 'bass', strings: [23, 28, 33, 38, 43], frets: 20 },
]

/** Open tunings are for chords, not for reaching low notes. */
export const OPEN_TUNINGS = new Set(['open-g', 'dadgad'])

export const getTuning = (id: string) => TUNINGS.find((tuning) => tuning.id === id) ?? TUNINGS[0]

export interface Fingering {
  step: number
  length: number
  string: number
  fret: number
  midi: number
}

export interface Tab {
  tuning: Tuning
  positions: Fingering[]
  /** Notes moved up or down an octave because the instrument can't reach them. */
  moved: number
}

type Place = { string: number; fret: number }

function placesFor(midi: number, tuning: Tuning): Place[] {
  const places: Place[] = []
  tuning.strings.forEach((open, string) => {
    const fret = midi - open
    if (fret >= 0 && fret <= tuning.frets) places.push({ string, fret })
  })
  return places
}

/** Brings a note into the instrument's range by octaves. */
function fitRange(midi: number, tuning: Tuning): number {
  const low = tuning.strings[0]
  const high = tuning.strings[tuning.strings.length - 1] + tuning.frets
  let note = midi
  while (note < low) note += 12
  while (note > high) note -= 12
  return note
}

interface Shape { places: Place[]; cost: number; position: number }

/** Every way to hold one chord (each note on its own string), cheapest first. */
function shapesFor(notes: number[], tuning: Tuning): Shape[] {
  const options = notes.map((midi) => placesFor(midi, tuning))
  const shapes: Shape[] = []
  const walk = (index: number, chosen: Place[]) => {
    if (shapes.length > 400) return
    if (index === notes.length) {
      const fretted = chosen.filter((place) => place.fret > 0).map((place) => place.fret)
      const span = fretted.length ? Math.max(...fretted) - Math.min(...fretted) : 0
      if (span > 5) return
      const position = fretted.length ? fretted.reduce((s, f) => s + f, 0) / fretted.length : 0
      const opens = chosen.length - fretted.length
      shapes.push({ places: [...chosen], position, cost: span * 1.5 + position * 0.12 - opens * 0.3 })
      return
    }
    for (const place of options[index]) {
      if (chosen.some((other) => other.string === place.string)) continue
      chosen.push(place)
      walk(index + 1, chosen)
      chosen.pop()
    }
  }
  walk(0, [])
  return shapes.sort((a, b) => a.cost - b.cost).slice(0, 24)
}

export function fingerRiff(riff: Riff, tuning: Tuning): Tab {
  let moved = 0
  const groups = new Map<number, RiffNote[]>()
  for (const note of riff.notes) {
    const midi = fitRange(note.midi, tuning)
    if (midi !== note.midi) moved += 1
    const group = groups.get(note.step) ?? []
    if (!group.some((other) => other.midi === midi)) group.push({ ...note, midi })
    groups.set(note.step, group)
  }
  const events = [...groups.entries()].sort((a, b) => a[0] - b[0]).map(([step, notes]) => {
    // More notes at once than strings: keep the lowest ones.
    const kept = [...notes].sort((a, b) => a.midi - b.midi).slice(0, tuning.strings.length)
    let shapes = shapesFor(kept.map((note) => note.midi), tuning)
    // A chord no hand can hold: drop the top note until it fits.
    let trimmed = kept
    while (!shapes.length && trimmed.length > 1) {
      trimmed = trimmed.slice(0, -1)
      shapes = shapesFor(trimmed.map((note) => note.midi), tuning)
    }
    return { step, notes: trimmed, shapes }
  })

  // Viterbi: cheapest path of shapes, where moving the hand costs.
  type Cell = { cost: number; from: number }
  const table: Cell[][] = []
  events.forEach((event, index) => {
    table.push(event.shapes.map((shape) => {
      if (index === 0) return { cost: shape.cost, from: -1 }
      const previous = events[index - 1]
      let best = { cost: Infinity, from: 0 }
      previous.shapes.forEach((before, from) => {
        const jump = shape.position && before.position ? Math.abs(shape.position - before.position) : 0
        const cost = table[index - 1][from].cost + shape.cost + jump * 0.8
        if (cost < best.cost) best = { cost, from }
      })
      return best
    }))
  })
  const choice: number[] = new Array(events.length).fill(0)
  if (events.length) {
    const last = table[events.length - 1]
    choice[events.length - 1] = last.reduce((best, cell, index) => (cell.cost < last[best].cost ? index : best), 0)
    for (let index = events.length - 1; index > 0; index -= 1) choice[index - 1] = table[index][choice[index]]?.from ?? 0
  }
  const positions: Fingering[] = []
  events.forEach((event, index) => {
    const shape = event.shapes[choice[index]]
    if (!shape) return
    event.notes.forEach((note, n) => positions.push({ step: event.step, length: note.length, string: shape.places[n].string, fret: shape.places[n].fret, midi: note.midi }))
  })
  return { tuning, positions, moved }
}

/** Picks the tuning that suits the riff: bass or guitar, and down-tuned when the notes go low. */
export function suggestTuning(riff: Riff, instrument: 'guitar' | 'bass'): Tuning {
  const lowest = Math.min(...riff.notes.map((note) => note.midi))
  const choices = TUNINGS.filter((tuning) => tuning.instrument === instrument && !OPEN_TUNINGS.has(tuning.id))
  const fits = choices.filter((tuning) => tuning.strings[0] <= lowest)
  if (!fits.length) return choices[0]
  // The highest-tuned option that still reaches the lowest note (closest to standard).
  const standard = fits.find((tuning) => tuning.id === (instrument === 'bass' ? 'bass' : 'standard'))
  if (standard) return standard
  return fits.reduce((best, tuning) => (tuning.strings[0] > best.strings[0] ? tuning : best))
}

const stringName = (midi: number, isTop: boolean) => {
  const name = NOTE_NAMES[midi % 12].replace('#', '#')
  return isTop && name === 'E' ? 'e' : name
}

/**
 * Writes the tab as text: highest string on top, one column per 16th, bar lines between bars,
 * `barsPerLine` bars to a line.
 */
export function renderTab(tab: Tab, bars: number, barsPerLine = 2): string {
  const { tuning } = tab
  const count = tuning.strings.length
  const width = tab.positions.some((place) => place.fret >= 10) ? 3 : 2
  const columns: string[][] = Array.from({ length: count }, () => new Array(bars * STEPS_PER_BAR).fill('-'.repeat(width)))
  for (const place of tab.positions) {
    if (place.step >= bars * STEPS_PER_BAR) continue
    columns[place.string][place.step] = String(place.fret).padEnd(width, '-')
  }
  const names = tuning.strings.map((open, index) => stringName(open, index === count - 1))
  const labelWidth = Math.max(...names.map((name) => name.length))
  const lines: string[] = []
  for (let start = 0; start < bars; start += barsPerLine) {
    const end = Math.min(bars, start + barsPerLine)
    for (let string = count - 1; string >= 0; string -= 1) {
      let line = `${names[string].padEnd(labelWidth)}|`
      for (let bar = start; bar < end; bar += 1) {
        line += columns[string].slice(bar * STEPS_PER_BAR, (bar + 1) * STEPS_PER_BAR).join('') + '|'
      }
      lines.push(line)
    }
    lines.push('')
  }
  return lines.join('\n').trimEnd()
}

/** Note names under each hit, for players who read names rather than tab. */
export function noteNames(riff: Riff): string {
  const groups = new Map<number, number[]>()
  for (const note of riff.notes) groups.set(note.step, [...(groups.get(note.step) ?? []), note.midi])
  return [...groups.entries()].sort((a, b) => a[0] - b[0]).map(([, notes]) => {
    const names = [...notes].sort((a, b) => a - b).map((midi) => `${NOTE_NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`)
    return names.length > 1 ? `[${names.join(' ')}]` : names[0]
  }).join(' ')
}
