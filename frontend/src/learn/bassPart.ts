import { NOTE_NAMES } from '../beatmaker/theory.js'
import { fingerRiff, getTuning, type Fingering, type Tuning } from '../riff/tab.js'
import { STEPS_PER_BAR, type Riff, type RiffNote } from '../riff/notes.js'
import { SongConductor } from '../song/player.js'
import { sectionStarts, totalBars, type SongSpec } from '../song/spec.js'
import { foldLeaps, hardSpots, type HardSpot } from './playable.js'

/**
 * The bass part of a Create song as notes you can learn: every note from the top of the song,
 * an easier version of it, and where each note sits on your bass (string, fret, finger). Pure.
 */

export type Difficulty = 'easy' | 'medium' | 'full'

export const DIFFICULTIES: { id: Difficulty; label: string; detail: string }[] = [
  { id: 'easy', label: 'Easy', detail: 'Root notes, two per bar' },
  { id: 'medium', label: 'Medium', detail: 'Eighth notes, no quick runs' },
  { id: 'full', label: 'Full', detail: 'Every note the band plays' },
]

/** Basses you can pick, lowest string first. */
export const BASS_TUNINGS = ['bass', 'bass-drop-d', 'bass-eb', 'bass-five'].map(getTuning)

/** Every bass note in the song, from bar 1, on the 16th-note grid. Chords keep their lowest note. */
export function songBassNotes(song: SongSpec): RiffNote[] {
  const conductor = new SongConductor(() => song)
  const steps = totalBars(song) * STEPS_PER_BAR
  const notes: RiffNote[] = []
  for (let step = 0; step < steps; step += 1) {
    const tick = conductor.tick()
    for (const event of tick.events) {
      if (event.part !== 'bass' || !event.notes.length) continue
      notes.push({ step, length: Math.max(1, event.steps), midi: Math.min(...event.notes), velocity: event.velocity })
    }
  }
  // One note at a time: a new note cuts the one before it.
  notes.sort((a, b) => a.step - b.step)
  return notes.map((note, index) => {
    const next = notes[index + 1]
    return next && next.step < note.step + note.length ? { ...note, length: Math.max(1, next.step - note.step) } : note
  })
}

/** A simpler line from the same notes. Easy: the lowest note of each half bar; medium: notes on 8ths. */
export function simplify(notes: RiffNote[], difficulty: Difficulty): RiffNote[] {
  if (difficulty === 'full') return notes
  if (difficulty === 'medium') {
    const kept = notes.filter((note) => note.step % 2 === 0)
    return kept.map((note, index) => {
      const next = kept[index + 1]
      const room = next ? next.step - note.step : note.length
      return { ...note, length: Math.max(2, Math.min(room, Math.max(note.length, 2))) }
    })
  }
  const half = STEPS_PER_BAR / 2
  const groups = new Map<number, RiffNote[]>()
  for (const note of notes) {
    const at = Math.floor(note.step / half) * half
    groups.set(at, [...(groups.get(at) ?? []), note])
  }
  return [...groups.entries()].sort((a, b) => a[0] - b[0]).map(([step, group]) => {
    const low = group.reduce((best, note) => (note.midi < best.midi ? note : best))
    return { step, length: half, midi: low.midi, velocity: Math.max(...group.map((note) => note.velocity)) }
  })
}

export interface LearnNote extends Fingering {
  /** 1 = index … 4 = pinky; 0 = open string. */
  finger: number
  name: string
}

export interface LearnPart {
  tuning: Tuning
  notes: LearnNote[]
  bars: number
  /** Notes moved an octave because this bass can't reach them. */
  moved: number
  /** Notes moved an octave to keep the line near your hand (Easy and Medium). */
  folded: number
  /** Quick or wide hand shifts still in the line. */
  hard: HardSpot[]
  /** The riff form, for the tab and piano roll. */
  riff: Riff
}

/** One finger per fret: the hand sits at a fret and moves only when a note is out of reach. */
export function assignFingers(positions: Fingering[]): number[] {
  let hand = positions.find((place) => place.fret > 0)?.fret ?? 1
  return positions.map((place) => {
    if (place.fret === 0) return 0
    if (place.fret < hand) hand = place.fret
    else if (place.fret > hand + 3) hand = place.fret - 3
    return place.fret - hand + 1
  })
}

export const noteLabel = (midi: number) => `${NOTE_NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`

/** The song's bass part, simplified, on the chosen bass. */
export function learnPart(song: SongSpec, difficulty: Difficulty, tuningId: string): LearnPart {
  const tuning = getTuning(tuningId)
  const bars = totalBars(song)
  const start = foldLeaps(simplify(songBassNotes(song), difficulty), tuning, difficulty)
  let notes = start.notes
  let folded = start.folded
  const place = (list: RiffNote[]) => {
    const tab = fingerRiff({ notes: list, bpm: song.bpm, root: song.root, scale: song.scale, bars }, tuning)
    const positions = [...tab.positions].sort((a, b) => a.step - b.step)
    return { tab, positions, hard: hardSpots(positions, difficulty) }
  }
  let placed = place(notes)
  // Easy and Medium: a shift that's still too wide gets the note an octave over, if that helps.
  for (let tries = 0; difficulty !== 'full' && placed.hard.length && tries < 24; tries += 1) {
    const spot = placed.hard[0]
    let best: { notes: RiffNote[]; placed: typeof placed } | undefined
    for (const shift of [-12, 12]) {
      const trial = notes.map((note) => (note.step === spot.step ? { ...note, midi: note.midi + shift } : note))
      const moved = trial.find((note) => note.step === spot.step)
      if (!moved || moved.midi < tuning.strings[0] || moved.midi > tuning.strings[tuning.strings.length - 1] + tuning.frets) continue
      const result = place(trial)
      if (result.hard.length < placed.hard.length && (!best || result.hard.length < best.placed.hard.length)) best = { notes: trial, placed: result }
    }
    if (!best) break
    notes = best.notes
    placed = best.placed
    folded += 1
  }
  const riff: Riff = { notes, bpm: song.bpm, root: song.root, scale: song.scale, bars }
  const { tab, positions, hard } = placed
  const fingers = assignFingers(positions)
  return {
    tuning,
    bars,
    moved: tab.moved,
    folded,
    hard,
    riff: { ...riff, notes: positions.map((place) => ({ step: place.step, length: place.length, midi: place.midi, velocity: notes.find((note) => note.step === place.step)?.velocity ?? 0.8 })) },
    notes: positions.map((place, index) => ({ ...place, finger: fingers[index], name: noteLabel(place.midi) })),
  }
}

/** The bass tuning that reaches the song's lowest note with the fewest notes moved: standard if it can. */
export function suggestBassTuning(song: SongSpec): string {
  const lowest = Math.min(...songBassNotes(song).map((note) => note.midi))
  if (!Number.isFinite(lowest)) return 'bass'
  const order = ['bass', 'bass-eb', 'bass-drop-d', 'bass-five']
  return order.find((id) => getTuning(id).strings[0] <= lowest) ?? 'bass-five'
}

/** Absolute step from the top of the song for a player position. */
export function absoluteStep(song: SongSpec, position: { sectionIndex: number; barInSection: number; step: number }): number {
  const start = sectionStarts(song)[position.sectionIndex] ?? 0
  return (start + position.barInSection) * STEPS_PER_BAR + position.step
}

/** The note sounding at a step (or undefined in a rest), and the next one to play. */
export function notesAround(notes: LearnNote[], step: number): { now?: LearnNote; next?: LearnNote } {
  let now: LearnNote | undefined
  let next: LearnNote | undefined
  for (const note of notes) {
    if (note.step <= step && step < note.step + note.length) now = note
    if (note.step > step) { next = note; break }
  }
  return { now, next }
}
