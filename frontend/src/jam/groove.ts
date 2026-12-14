import type { GenreDefinition } from '../beatmaker/genres'
import { SCALES, type ScaleName } from '../beatmaker/theory'
import type { JamNote } from './listen'

/**
 * Turns the notes you played into a groove the band can lock to: the tempo, where the bar
 * starts, the key, the root of each bar and how long your loop is. All pure and tested.
 */

export interface Groove {
  bpm: number
  /** Audio-clock seconds of a downbeat (bar 1, beat 1). */
  downbeat: number
  /** Key root as a pitch class (0 = C) and scale. */
  key: { root: number; scale: ScaleName }
  /** Root pitch class of each bar of your loop. */
  roots: number[]
  /** How sure the tempo is, 0–1. */
  confidence: number
}

const gauss = (x: number, sigma: number) => Math.exp(-((x / sigma) ** 2) / 2)

/**
 * The tempo that best explains the gaps between your notes: every gap should be a whole number
 * of 8th notes. Ties between half and double tempo go to the genre's usual speed.
 */
export function estimateTempo(times: number[], preferred = 120, range: [number, number] = [70, 190]): { bpm: number; confidence: number } {
  const gaps: number[] = []
  for (let a = 0; a < times.length; a++) {
    for (let b = a + 1; b < times.length && b <= a + 4; b++) {
      const gap = times[b] - times[a]
      if (gap > 0.06 && gap < 2.5) gaps.push(gap)
    }
  }
  if (gaps.length < 3) return { bpm: preferred, confidence: 0 }
  let best = { bpm: preferred, score: -1 }
  const scores: number[] = []
  for (let bpm = range[0]; bpm <= range[1]; bpm += 0.5) {
    const eighth = 30 / bpm
    let fit = 0
    for (const gap of gaps) {
      const units = gap / eighth
      const nearest = Math.max(1, Math.round(units))
      // Gaps of an 8th or more must land on the grid; 16ths are allowed but count for less.
      const sixteenth = Math.abs(units * 2 - Math.round(units * 2))
      fit += Math.max(gauss(units - nearest, 0.09), 0.55 * gauss(sixteenth / 2, 0.06))
    }
    fit /= gaps.length
    const prior = gauss(Math.log2(bpm / preferred), 0.45)
    const score = fit * (0.6 + 0.4 * prior)
    scores.push(fit)
    if (score > best.score) best = { bpm, score }
  }
  const mean = scores.reduce((sum, value) => sum + value, 0) / scores.length
  return { bpm: Math.round(best.bpm * 2) / 2, confidence: Math.max(0, Math.min(1, (best.score - mean) * 3)) }
}

/**
 * Where the bars start. People usually start a riff on the one, so the first note is the
 * downbeat, nudged so the notes as a whole sit on the 16th grid.
 */
export function estimateDownbeat(times: number[], bpm: number): number {
  if (!times.length) return 0
  const sixteenth = 15 / bpm
  const first = times[0]
  let shift = 0
  let weight = 0
  for (const time of times) {
    const units = (time - first) / sixteenth
    const off = units - Math.round(units)
    shift += off * sixteenth
    weight += 1
  }
  return first + (weight ? shift / weight : 0)
}

const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]

function correlate(weights: number[], profile: number[], shift: number) {
  const meanW = weights.reduce((sum, value) => sum + value, 0) / 12
  const meanP = profile.reduce((sum, value) => sum + value, 0) / 12
  let top = 0, a = 0, b = 0
  for (let index = 0; index < 12; index++) {
    const w = weights[(index + shift) % 12] - meanW
    const p = profile[index] - meanP
    top += w * p
    a += w * w
    b += p * p
  }
  return a && b ? top / Math.sqrt(a * b) : 0
}

/** How long each pitch class sounded (a note lasts until the next one, at most a bar). */
export function pitchWeights(notes: JamNote[], barSeconds = 2): number[] {
  const weights = new Array(12).fill(0)
  const pitched = notes.filter((note) => note.midi !== undefined)
  pitched.forEach((note, index) => {
    const next = pitched[index + 1]?.time ?? note.time + barSeconds / 4
    weights[((note.midi! % 12) + 12) % 12] += Math.min(barSeconds, Math.max(0.05, next - note.time)) * (0.5 + note.velocity)
  })
  return weights
}

/**
 * The key (Krumhansl-Schmuckler), leaning toward the note the riff starts on. Minor-sounding keys use the genre's own dark scale (phrygian
 * for metal and so on) when it is a minor one.
 */
export function estimateKey(notes: JamNote[], genre?: GenreDefinition): { root: number; scale: ScaleName } {
  const weights = pitchWeights(notes)
  // Riffs usually start on the home note: it breaks ties like E minor against G major.
  const first = notes.find((note) => note.midi !== undefined)?.midi
  if (first !== undefined) weights[((first % 12) + 12) % 12] *= 1.25
  let best = { root: 0, minor: true, score: -Infinity }
  for (let root = 0; root < 12; root++) {
    const major = correlate(weights, MAJOR_PROFILE, root)
    const minor = correlate(weights, MINOR_PROFILE, root)
    if (major > best.score) best = { root, minor: false, score: major }
    if (minor > best.score) best = { root, minor: true, score: minor }
  }
  const genreScale = genre?.key.scale
  const darkGenre = Boolean(genreScale && SCALES[genreScale][2] === 3)
  // Riffs of roots and fifths (no third) don't say major or minor: go with the genre.
  const total = weights.reduce((sum, value) => sum + value, 0) || 1
  const thirds = (weights[(best.root + 3) % 12] + weights[(best.root + 4) % 12]) / total
  const minor = thirds < 0.05 ? darkGenre || !genre : best.minor
  const scale: ScaleName = minor ? (darkGenre ? genreScale! : 'minor') : 'major'
  return { root: best.root, scale }
}

/**
 * The root of each bar: the note that sounds longest, with extra weight on the one and on
 * beat 3, and on the lowest note (bass players land on roots there).
 */
export function barRoots(notes: JamNote[], downbeat: number, bpm: number, bars: number): (number | undefined)[] {
  const bar = (60 / bpm) * 4
  const beat = bar / 4
  const out: (number | undefined)[] = []
  for (let index = 0; index < bars; index++) {
    const start = downbeat + index * bar
    const weights = new Array(12).fill(0)
    const inBar = notes.filter((note) => note.midi !== undefined && note.time >= start - beat * 0.25 && note.time < start + bar - beat * 0.25)
    if (!inBar.length) { out.push(undefined); continue }
    const lowest = Math.min(...inBar.map((note) => note.midi!))
    inBar.forEach((note, at) => {
      const next = inBar[at + 1]?.time ?? start + bar
      const position = (note.time - start) / beat
      const strong = Math.abs(position) < 0.3 ? 3 : Math.abs(position - 2) < 0.3 ? 1.6 : 1
      const low = note.midi === lowest ? 1.4 : 1
      weights[((note.midi! % 12) + 12) % 12] += Math.max(0.05, next - note.time) * strong * low
    })
    out.push(weights.indexOf(Math.max(...weights)))
  }
  return out
}

/**
 * The shortest loop (1, 2, 4 or 8 bars) your bar roots repeat in. Gaps are filled from the loop.
 * Undefined while it can't tell yet (3 bars heard that don't repeat: wait for the 4th).
 */
export function loopOf(roots: (number | undefined)[]): number[] | undefined {
  const known = roots.map((root, index) => root ?? roots[index - 1] ?? roots.find((value) => value !== undefined) ?? 0)
  for (const length of [1, 2, 4, 8]) {
    if (length > known.length) break
    let same = 0
    let compared = 0
    for (let index = length; index < known.length; index++) {
      compared += 1
      if (known[index] === known[index - length]) same += 1
    }
    if (compared === 0 || same / compared >= 0.75) return known.slice(0, length)
  }
  if ([1, 2, 4, 8].includes(known.length)) return known
  return known.length > 8 ? known.slice(0, 8) : undefined
}

/**
 * Harmony for one bar of the band, built on your root: the chord quality the key gives that
 * root (so the guitar answers in key), or a power chord on a root outside the key.
 */
export function harmonyFor(rootPc: number, key: { root: number; scale: ScaleName }): { root: number; scale: ScaleName; degree: number } {
  const intervals = SCALES[key.scale]
  const step = intervals.findIndex((interval) => (key.root + interval) % 12 === rootPc)
  if (step < 0) return { root: rootPc, scale: 'minor', degree: 1 }
  // Rotate the key's scale so this root is degree 1: same notes, chord built on the root.
  const third = (intervals[(step + 2) % 7] - intervals[step] + 12) % 12
  return { root: rootPc, scale: third === 4 ? 'major' : 'minor', degree: 1 }
}

/** How hard you're playing right now: 0 calm, 1 normal, 2 going for it. */
export function energyOf(notes: JamNote[], bpm: number): 0 | 1 | 2 {
  if (!notes.length) return 0
  const bar = (60 / bpm) * 4
  const perBar = notes.length / Math.max(1, (notes[notes.length - 1].time - notes[0].time + bar / 4) / bar)
  const loud = notes.reduce((sum, note) => sum + note.velocity, 0) / notes.length
  const drive = perBar / 16 + loud * 0.8
  return drive > 1.6 ? 2 : drive > 0.9 ? 1 : 0
}

/** Everything the band needs, from the notes heard while listening. Undefined until it's sure enough. */
export function learnGroove(notes: JamNote[], genre: GenreDefinition): Groove | undefined {
  if (notes.length < 6) return undefined
  const times = notes.map((note) => note.time)
  const { bpm, confidence } = estimateTempo(times, genre.bpm.default, [Math.max(60, genre.bpm.min - 30), Math.min(200, genre.bpm.max + 30)])
  const bar = (60 / bpm) * 4
  const span = times[times.length - 1] - times[0]
  // Hear at least 4 bars, so a 4-bar riff is heard whole before the band joins.
  if (span < bar * 3.5) return undefined
  const downbeat = estimateDownbeat(times, bpm)
  const bars = Math.max(1, Math.min(8, Math.floor((span + bar / 4) / bar)))
  const roots = loopOf(barRoots(notes, downbeat, bpm, bars))
  if (!roots) return undefined
  const key = estimateKey(notes, genre)
  return { bpm, downbeat, key, roots, confidence }
}
