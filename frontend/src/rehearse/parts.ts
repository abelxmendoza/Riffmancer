import { fingerRiff, type Tuning } from '../riff/tab'

/**
 * Turning a song's stems into parts a band can learn. Everything here works on notes in seconds,
 * not on a tempo grid, so a song that drifts still lines up. Pure, so it is tested.
 */

export type PartKind = 'bass' | 'guitar' | 'keys' | 'drums'

export interface TimedNote {
  start: number
  end: number
  midi: number
  velocity: number
  /** The string it's played on, and whether the player chose it (otherwise the fingering finder does). */
  string?: number
  pinned?: boolean
}

export interface PartInfo { file: string; name: string; kind: PartKind }

/** What to call a stem and how to teach it. Voices are sung, not played, so they aren't parts. */
export function partOf(fileName: string): PartInfo | undefined {
  const base = fileName.split('/').pop()!
  if (base.startsWith('.') || fileName.includes('__MACOSX') || !/\.(wav|mp3|m4a|aac|flac|ogg|opus|aiff?)$/i.test(base)) return undefined
  const words = base.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').toLowerCase()
  const kinds: [RegExp, string, PartKind][] = [
    [/\b(vocals?|vox|voice|singer|choir)\b/, '', 'keys'],
    [/\bbass\b/, 'Bass', 'bass'],
    [/\bdrums?\b/, 'Drums', 'drums'],
    [/\bpercussion\b/, 'Percussion', 'drums'],
    [/\bguitars?\b/, 'Guitar', 'guitar'],
    [/\b(keyboards?|keys|piano|organ)\b/, 'Keys', 'keys'],
    [/\bsynths?\b/, 'Synth', 'keys'],
    [/\bstrings?\b/, 'Strings', 'keys'],
    [/\bbrass\b/, 'Brass', 'keys'],
    [/\bwoodwinds?\b/, 'Woodwinds', 'keys'],
  ]
  const found = kinds.find(([pattern]) => pattern.test(words))
  return found?.[1] ? { file: fileName, name: found[1], kind: found[2] } : undefined
}

const TOGETHER = 0.045

/** Notes that start together, earliest first. */
export function groupNotes<T extends { start: number }>(notes: readonly T[], together = TOGETHER): T[][] {
  const groups: T[][] = []
  for (const note of [...notes].sort((a, b) => a.start - b.start)) {
    const last = groups.at(-1)
    if (last && note.start - last[0].start < together) last.push(note)
    else groups.push([note])
  }
  return groups
}

/** Overtones sit this many semitones over the note that made them. */
const OVERTONES = new Set([12, 19, 24, 28, 31, 34, 36])

/**
 * A bass plays one note at a time, but its overtones get heard as extra notes, sometimes louder
 * than the note itself. Two neighbours in that stack (a fifth apart) give away a missing bottom.
 */
export function cleanBass(notes: readonly TimedNote[], lowest = 23): TimedNote[] {
  const line: TimedNote[] = []
  for (const group of groupNotes(notes.filter((note) => note.end - note.start >= 0.06))) {
    const byPitch = [...group].sort((a, b) => a.midi - b.midi)
    let root = byPitch[0].midi
    if (root - 12 >= lowest && root > 40 && byPitch.some((note) => note.midi === root + 7)) root -= 12
    const own = byPitch.filter((note) => note.midi === root || OVERTONES.has(note.midi - root))
    line.push({ start: group[0].start, end: Math.max(...own.map((note) => note.end)), midi: root, velocity: Math.max(...own.map((note) => note.velocity)) })
  }
  return tidyLine(settleOctaves(line))
}

/** A lone jump of an octave that comes straight back is the ear slipping, not the player. */
function settleOctaves(line: TimedNote[]): TimedNote[] {
  return line.map((note, index) => {
    const near = line.slice(Math.max(0, index - 4), index + 5).filter((other) => other !== note && other.midi % 12 === note.midi % 12)
    const lower = near.filter((other) => other.midi === note.midi - 12).length
    const same = near.filter((other) => other.midi === note.midi).length
    return lower >= 2 && lower > same * 2 ? { ...note, midi: note.midi - 12 } : note
  })
}

/** The fade in and out put on a slice before measuring it. Most slices are the same length, so it's kept. */
let fade = new Float64Array(0)
function fadeOf(length: number): Float64Array {
  if (fade.length !== length) fade = Float64Array.from({ length }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (length - 1)))
  return fade
}

/** How strong one pitch is in a slice of sound, trying a little either side for tuning. */
function strength(samples: Float32Array, from: number, length: number, rate: number, pitch: number): number {
  let best = 0
  const shape = fadeOf(length)
  for (const off of [0.985, 0.9925, 1, 1.0075, 1.015]) {
    const turn = 2 * Math.cos((2 * Math.PI * pitch * off) / rate)
    let one = 0, two = 0
    for (let i = 0; i < length; i++) {
      const next = samples[from + i] * shape[i] + turn * one - two
      two = one; one = next
    }
    best = Math.max(best, Math.sqrt(Math.max(0, one * one + two * two - turn * one * two)))
  }
  return best
}

/**
 * Low notes get written an octave high, because their second overtone is the loud one. The odd overtones
 * of the lower note settle it: they only sound when the lower note was played. Checked note by note
 * against a separate pitch tracker on a real Suno bass.
 */
export function checkOctaves(notes: readonly TimedNote[], samples: Float32Array, rate: number, lowest = 23): TimedNote[] {
  return notes.map((note) => {
    const from = Math.round((note.start + 0.015) * rate), length = Math.min(Math.round(Math.max(note.end - note.start, 0.15) * rate), Math.round(0.2 * rate), samples.length - from)
    if (note.pinned || note.midi - 12 < lowest || length < 0.07 * rate) return note
    const low = 440 * 2 ** ((note.midi - 12 - 69) / 12)
    let odd = 0, even = 0
    for (let part = 1; part <= 8; part++) { const heard = strength(samples, from, length, rate, low * part); if (part % 2) odd += heard; else even += heard }
    return odd > even * 0.35 ? { ...note, midi: note.midi - 12 } : note
  })
}

/** One note ends where the next begins. */
function tidyLine(line: TimedNote[]): TimedNote[] {
  return line.map((note, index) => ({ ...note, end: Math.max(note.start + 0.05, Math.min(note.end, line[index + 1]?.start ?? Infinity)) }))
}

/** Chords and lines on guitar and keys: drops blips, overtones quieter than their note, and doubled notes. */
export function cleanChords(notes: readonly TimedNote[], voices: number): TimedNote[] {
  const solid = notes.filter((note) => note.end - note.start >= 0.07 && note.velocity >= 0.28)
  return groupNotes(solid).flatMap((group) => {
    const kept = [...group].sort((a, b) => a.midi - b.midi)
      .filter((note, _, all) => !all.some((under) => OVERTONES.has(note.midi - under.midi) && note.velocity < under.velocity * 0.9))
      .filter((note, index, all) => all.findIndex((other) => other.midi === note.midi) === index)
    return kept.sort((a, b) => b.velocity - a.velocity).slice(0, voices).map((note) => ({ ...note, start: group[0].start })).sort((a, b) => a.midi - b.midi)
  })
}

export interface FretNote extends TimedNote { string: number; fret: number }

/** Where to put each note on the neck: easy stretches, little jumping about. */
export function onTheNeck(notes: readonly TimedNote[], tuning: Tuning): FretNote[] {
  const groups = groupNotes(notes)
  const tab = fingerRiff({ notes: groups.flatMap((group, step) => group.map((note) => ({ midi: note.midi, step, length: 1, velocity: note.velocity }))), bpm: 120, root: 0, scale: 'minor', bars: 1 }, tuning)
  return tab.positions.flatMap((place) => {
    const group = groups[place.step]
    const note = group.find((candidate) => (candidate.midi - place.midi) % 12 === 0)
    if (!note) return []
    const own = note.pinned && note.string !== undefined && place.midi >= tuning.strings[note.string] && place.midi - tuning.strings[note.string] <= tuning.frets
    return [{ ...note, midi: place.midi, string: own ? note.string! : place.string, fret: own ? place.midi - tuning.strings[note.string!] : place.fret }]
  })
}

/** A different string the same note can be played on, or undefined when there's only one. */
export function nextString(note: FretNote, tuning: Tuning): number | undefined {
  const places = tuning.strings.map((open, string) => ({ string, fret: note.midi - open })).filter(({ fret }) => fret >= 0 && fret <= tuning.frets)
  if (places.length < 2) return undefined
  return places[(places.findIndex(({ string }) => string === note.string) + 1) % places.length].string
}
