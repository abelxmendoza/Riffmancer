import type { GenreDefinition } from './genres'
import type { BandEvent, Harmony } from './pattern'
import { scaleStepToMidi } from './theory'

/**
 * Guitar-solo generator. Pure data in, note events out — no audio code.
 * A solo is 4 bars of 16th-note steps. Notes are scale steps above the current
 * chord root (same convention as song lead patterns), so the solo always fits
 * the harmony the band is playing. Bends are semitone targets the engine
 * glides to during the note.
 */

export interface SoloNote {
  /** Step within the solo (0 = first 16th of bar 1). */
  step: number
  /** Scale steps above the chord root. */
  scaleStep: number
  /** Length in 16th-note steps. */
  steps: number
  velocity: number
  /** Semitones to bend up to (0/undefined = no bend). */
  bend?: number
}

export const SOLO_BARS = 4
export const SOLO_STEPS = SOLO_BARS * 16

type Random = () => number

function seeded(seed: number): Random {
  let state = seed >>> 0 || 1
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

const CHORD_TONES = [0, 2, 4, 7, 9, 11, 14]

/** Fast scale run: mostly stepwise motion with direction flips, landing on chord tones. */
function run(random: Random, startStep: number, count: number, from: number, direction: 1 | -1): { notes: SoloNote[]; end: number } {
  const notes: SoloNote[] = []
  let current = from
  let dir = direction
  for (let i = 0; i < count; i += 1) {
    notes.push({ step: startStep + i, scaleStep: current, steps: 1, velocity: 0.82 + random() * 0.18 })
    const leap = random() < 0.18 ? 2 : 1
    current += dir * leap
    if (current > 16) { current = 14; dir = -1 }
    if (current < 4) { current = 7; dir = 1 }
    if (random() < 0.12) dir = (dir * -1) as 1 | -1
  }
  return { notes, end: current }
}

/**
 * Builds one solo in the genre's solo style. Same seed + style = same solo,
 * so tests and "play that again" are repeatable.
 */
export function generateSolo(genre: GenreDefinition, seed: number): SoloNote[] {
  const random = seeded(seed)
  const style = genre.soloStyle ?? (genre.family === 'metal' || genre.id === 'metal' ? 'shred' : 'melodic')
  const notes: SoloNote[] = []

  if (style === 'doom') {
    // Slow, huge bends and held notes. Space is the point.
    const line = [7, 9, 7, 4, 7, 11, 9, 7]
    line.forEach((scaleStep, index) => {
      notes.push({ step: index * 8, scaleStep, steps: 7, velocity: 0.95, bend: index % 2 === 0 ? 2 : 1 })
    })
    return notes
  }

  if (style === 'tremolo') {
    // Black-metal tremolo picking: one note hammered, shifting by phrase.
    const phrases = [14, 12, 11, 9, 12, 14, 16, 14]
    phrases.forEach((scaleStep, phrase) => {
      for (let i = 0; i < 8; i += 1) {
        notes.push({ step: phrase * 8 + i, scaleStep, steps: 1, velocity: i % 2 === 0 ? 0.95 : 0.78 })
      }
    })
    return notes
  }

  if (style === 'djent') {
    // Rhythmic stabs and tapped-sounding arpeggio bursts with gaps.
    const hits = [0, 3, 6, 8, 11, 14, 16, 19, 22, 24, 27, 30, 32, 35, 38, 40, 43, 46, 48, 51, 54, 56, 59, 62]
    let current = 7
    hits.forEach((step, index) => {
      current = CHORD_TONES[Math.floor(random() * CHORD_TONES.length)] + 7
      notes.push({ step, scaleStep: current, steps: index % 4 === 3 ? 2 : 1, velocity: 0.9, bend: index === hits.length - 1 ? 2 : undefined })
    })
    return notes
  }

  if (style === 'blues') {
    // Pentatonic call and answer: a bend from the fourth up to the fifth, a quick lick down,
    // the same idea answered lower, then a long held bend. Scale steps 0 2 3 4 6 (+7) are the
    // root, third, fourth, fifth and seventh: the box shape every blues player knows.
    const pent = [7, 9, 10, 11, 13, 14, 16, 17]
    const lick = (start: number, from: number): SoloNote[] => {
      const out: SoloNote[] = []
      let index = from
      for (let i = 0; i < 6; i += 1) {
        out.push({ step: start + i * 2 - (i > 2 ? 1 : 0), scaleStep: pent[Math.max(0, Math.min(pent.length - 1, index))], steps: i === 5 ? 4 : 1, velocity: 0.8 + random() * 0.15 })
        index -= random() < 0.75 ? 1 : -1
      }
      return out
    }
    notes.push({ step: 0, scaleStep: 10, steps: 6, velocity: 1, bend: 2 })
    notes.push(...lick(8, 5))
    notes.push({ step: 22, scaleStep: 7, steps: 8, velocity: 0.9 })
    notes.push({ step: 32, scaleStep: 14, steps: 4, velocity: 1, bend: 2 })
    notes.push(...lick(38, 6))
    notes.push({ step: 52, scaleStep: 11, steps: 12, velocity: 1, bend: 1 })
    return notes.sort((a, b) => a.step - b.step)
  }

  if (style === 'melodic') {
    const line = [4, 7, 9, 7, 4, 2, 4, 7, 9, 11, 9, 7, 4, 2, 0, 4]
    line.forEach((scaleStep, index) => {
      notes.push({ step: index * 4, scaleStep: scaleStep + 7, steps: 3, velocity: 0.85, bend: index % 4 === 3 ? 1 : undefined })
    })
    return notes
  }

  // Shred (default metal): opening bend, two fast runs, a tapping-style
  // arpeggio, then a held high bend to finish.
  notes.push({ step: 0, scaleStep: 12, steps: 4, velocity: 1, bend: 2 })
  const first = run(random, 4, 12, 14, -1)
  notes.push(...first.notes)
  notes.push({ step: 16, scaleStep: 9, steps: 2, velocity: 0.95, bend: 1 })
  const second = run(random, 18, 14, 7, 1)
  notes.push(...second.notes)
  // Arpeggio sweep up and down (tapping feel).
  const arp = [7, 11, 14, 16, 14, 11, 7, 11, 14, 16, 18, 16, 14, 11]
  arp.forEach((scaleStep, index) => {
    notes.push({ step: 32 + index, scaleStep, steps: 1, velocity: 0.88 + (index % 3) * 0.05 })
  })
  const third = run(random, 46, 10, 16, -1)
  notes.push(...third.notes)
  notes.push({ step: 56, scaleStep: 14, steps: 8, velocity: 1, bend: 2 })
  return notes.sort((a, b) => a.step - b.step)
}

/** Lead events for one step of a solo, pitched against the current chord. */
export function soloEventsAt(solo: SoloNote[], stepInSolo: number, harmony: Harmony): BandEvent[] {
  return solo
    .filter((note) => note.step === stepInSolo)
    .map((note) => ({
      part: 'lead' as const,
      notes: [scaleStepToMidi(harmony.degree - 1 + note.scaleStep, harmony.root, harmony.scale, 60)],
      steps: note.steps,
      velocity: note.velocity,
      bend: note.bend,
    }))
}

/** Dense lead pattern (song-spec notation) for a solo section, from the same generator. */
export function soloLeadPattern(genre: GenreDefinition, seed: number): string {
  const chars = Array<string>(64).fill('.')
  for (const note of generateSolo(genre, seed)) {
    if (note.step >= 64) continue
    chars[note.step] = String(Math.min(9, Math.max(0, note.scaleStep - 7)))
    for (let hold = 1; hold < note.steps && note.step + hold < 64; hold += 1) {
      if (chars[note.step + hold] === '.') chars[note.step + hold] = '-'
    }
  }
  return chars.join('')
}
