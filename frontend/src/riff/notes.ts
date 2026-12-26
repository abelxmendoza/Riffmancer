import { inScale, NOTE_NAMES, SCALES, snapToScale, type ScaleName } from '../beatmaker/theory.js'

/**
 * A riff as notes on a 16th-note grid, and the clean-up that gets it there from a raw
 * transcription: tempo, timing, stray notes, off-key notes, key. Pure, so it is all unit-tested.
 */

/** A note as heard, in seconds (what the transcriber returns). */
export interface RawNote {
  midi: number
  start: number
  duration: number
  /** 0–1 */
  velocity: number
}

/** A note on the grid. A step is a 16th note; 16 steps make a bar of 4/4. */
export interface RiffNote {
  midi: number
  step: number
  length: number
  velocity: number
}

export interface Riff {
  notes: RiffNote[]
  bpm: number
  root: number
  scale: ScaleName
  bars: number
}

export const STEPS_PER_BAR = 16
export const MAX_BARS = 8

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))
const mod = (value: number, size: number) => ((value % size) + size) % size

export function keyName(root: number, scale: ScaleName): string {
  const label: Record<ScaleName, string> = { major: 'major', minor: 'minor', dorian: 'dorian', phrygian: 'phrygian', mixolydian: 'mixolydian', harmonicMinor: 'harmonic minor' }
  return `${NOTE_NAMES[mod(root, 12)]} ${label[scale]}`
}

/** Notes that start together (a chord or a double stop) count as one hit when finding the beat. */
export function onsetTimes(notes: RawNote[], together = 0.045): { time: number; weight: number }[] {
  const sorted = [...notes].sort((a, b) => a.start - b.start)
  const hits: { time: number; weight: number }[] = []
  for (const note of sorted) {
    const last = hits[hits.length - 1]
    if (last && note.start - last.time < together) last.weight = Math.max(last.weight, note.velocity)
    else hits.push({ time: note.start, weight: note.velocity })
  }
  return hits
}

/**
 * Finds the tempo whose 16th-note grid the notes land on best, with a gentle pull toward
 * 120 BPM. Half and double time explain a riff equally well, so the pull decides between
 * them; the screen has buttons to halve or double. Then fits the grid's start and exact speed
 * by least squares, which absorbs a player drifting slowly.
 */
export function estimateRiffTempo(notes: RawNote[], range: [number, number] = [70, 200]): { bpm: number; offset: number; confidence: number } {
  const hits = onsetTimes(notes)
  if (hits.length < 3) return { bpm: 120, offset: hits[0]?.time ?? 0, confidence: 0 }
  // Score each tempo by how well every hit lands on its 16th-note grid (best grid start), so a
  // tempo that is slightly off pays for the drift across the whole riff.
  let best = { bpm: 120, score: -Infinity }
  const scores: number[] = []
  const first = hits[0].time
  const totalWeight = hits.reduce((sum, hit) => sum + hit.weight, 0)
  for (let bpm = range[0]; bpm <= range[1]; bpm += 0.25) {
    const step = 60 / bpm / 4
    let fit = 0
    for (let shift = 0; shift < 12; shift += 1) {
      const offset = first - (shift / 12 - 0.5) * step * 0.5
      let sum = 0
      for (const hit of hits) {
        const position = (hit.time - offset) / step
        const error = position - Math.round(position)
        // Off-beat 16ths are a little less likely than 8ths.
        const onEighth = mod(Math.round(position), 2) === 0 ? 1 : 0.9
        sum += hit.weight * Math.exp(-(error * error) / (2 * 0.12 * 0.12)) * onEighth
      }
      fit = Math.max(fit, sum / totalWeight)
    }
    const prior = Math.exp(-((Math.log2(bpm / 120)) ** 2) / (2 * 0.6 * 0.6))
    const score = fit * (0.8 + 0.2 * prior)
    scores.push(score)
    if (score > best.score) best = { bpm, score }
  }
  const sortedScores = [...scores].sort((a, b) => a - b)
  const median = sortedScores[Math.floor(sortedScores.length / 2)] || 1e-6

  // Least-squares fit of hit times to whole steps refines the tempo and the grid's start.
  let step = 60 / best.bpm / 4
  let offset = first
  for (let pass = 0; pass < 3; pass += 1) {
    const indices = hits.map((hit) => Math.round((hit.time - offset) / step))
    const n = hits.length
    const meanX = indices.reduce((sum, x) => sum + x, 0) / n
    const meanY = hits.reduce((sum, hit) => sum + hit.time, 0) / n
    let covariance = 0
    let variance = 0
    hits.forEach((hit, index) => {
      covariance += (indices[index] - meanX) * (hit.time - meanY)
      variance += (indices[index] - meanX) ** 2
    })
    if (variance > 0) {
      const fitted = covariance / variance
      // Never let the fit wander off the chosen tempo by more than 4%.
      if (Math.abs(fitted / step - 1) < 0.04) step = fitted
    }
    offset = meanY - step * meanX
    // Keep the start at or just before the first note.
    offset = first - mod(first - offset, step)
    if (first - offset > step / 2) offset += step
  }
  const bpm = Math.round((60 / step / 4) * 10) / 10
  return { bpm, offset, confidence: clamp((best.score / median - 1) / 1.5, 0, 1) }
}

/** Krumhansl–Kessler key profiles. */
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]

function correlation(a: number[], b: number[]): number {
  const meanA = a.reduce((s, x) => s + x, 0) / a.length
  const meanB = b.reduce((s, x) => s + x, 0) / b.length
  let top = 0
  let left = 0
  let right = 0
  for (let i = 0; i < a.length; i += 1) {
    top += (a[i] - meanA) * (b[i] - meanB)
    left += (a[i] - meanA) ** 2
    right += (b[i] - meanB) ** 2
  }
  return left && right ? top / Math.sqrt(left * right) : 0
}

/**
 * Works out the key from the notes themselves (in playing order): how long each pitch is held, with extra weight
 * on low notes (riffs keep coming back to the root on the low string). Then picks the mode that
 * fits best: heavy riffs often use the flat second (phrygian), and so on.
 */
export function detectKey(notes: { midi: number; weight: number }[]): { root: number; scale: ScaleName; fit: number } {
  if (!notes.length) return { root: 9, scale: 'minor', fit: 0 }
  const histogram = new Array(12).fill(0)
  const lowest = Math.min(...notes.map((note) => note.midi))
  for (const note of notes) {
    const lowBoost = note.midi - lowest < 7 ? 1.6 : 1
    histogram[mod(note.midi, 12)] += note.weight * lowBoost
  }
  let best = { root: 0, minor: true, score: -Infinity }
  for (let root = 0; root < 12; root += 1) {
    const rotated = histogram.map((_, index) => histogram[mod(index + root, 12)])
    // Riffs keep coming home to their lowest note and usually start on it: a nudge toward that root.
    const home = (root === mod(lowest, 12) ? 0.08 : 0) + (root === mod(notes[0].midi, 12) ? 0.04 : 0)
    const major = correlation(rotated, MAJOR_PROFILE) + home
    const minor = correlation(rotated, MINOR_PROFILE) + home + 0.02 // heavier genres lean minor
    if (major > best.score) best = { root, minor: false, score: major }
    if (minor > best.score) best = { root, minor: true, score: minor }
  }
  const total = histogram.reduce((s, x) => s + x, 0) || 1
  const share = (interval: number) => histogram[mod(best.root + interval, 12)] / total
  const candidates: ScaleName[] = best.minor ? ['minor', 'phrygian', 'dorian', 'harmonicMinor'] : ['major', 'mixolydian']
  let scale: ScaleName = candidates[0]
  let fit = -Infinity
  for (const candidate of candidates) {
    const steps = SCALES[candidate] as readonly number[]
    let inside = 0
    for (let pc = 0; pc < 12; pc += 1) if (steps.includes(pc)) inside += share(pc)
    // Prefer the plain scale unless another explains clearly more of what was played.
    const score = inside - (candidate === candidates[0] ? 0 : 0.08)
    if (score > fit) { fit = score; scale = candidate }
  }
  return { root: best.root, scale, fit: clamp(fit, 0, 1) }
}

export interface CleanOptions {
  bpm?: number
  root?: number
  scale?: ScaleName
  /** Move notes outside the key onto it. On by default; off keeps blue notes and chromatic runs. */
  fixKey?: boolean
}

export interface CleanResult {
  riff: Riff
  /** What the clean-up did, in plain words. */
  changes: string[]
  tempoConfidence: number
}

/** Removes junk a transcription tends to have: tiny blips, quiet ghosts, split notes, overtones. */
export function removeStrays(raw: RawNote[]): { notes: RawNote[]; removed: number } {
  if (!raw.length) return { notes: [], removed: 0 }
  const loudest = Math.max(...raw.map((note) => note.velocity))
  let notes = raw.filter((note) => note.duration >= 0.045 && note.velocity >= loudest * 0.18)
  // Tidy notes the transcriber split in two (same pitch, no gap).
  notes = [...notes].sort((a, b) => a.midi - b.midi || a.start - b.start)
  const joined: RawNote[] = []
  for (const note of notes) {
    const last = joined[joined.length - 1]
    const touching = last && last.midi === note.midi && note.start - (last.start + last.duration) < 0.03
    if (touching && last.duration < 0.1 && last.velocity < note.velocity * 0.75) {
      // A quiet blip just before the real attack (the model heard the pick early): keep the attack.
      joined[joined.length - 1] = { ...note }
    } else if (touching && note.duration < 0.07 && note.velocity < last.velocity * 0.6) {
      // A weak tail fragment of a ringing note. (A strong repeat is a real re-pick, so it stays.)
      last.duration = Math.max(last.duration, note.start + note.duration - last.start)
    } else joined.push({ ...note })
  }
  // Drop overtones: an octave, octave-and-a-fifth, two octaves (and so on) above a louder note that starts at the same time.
  const kept = joined.filter((note) => !joined.some((other) => other !== note
    && [12, 19, 24, 28, 31].includes(note.midi - other.midi)
    && Math.abs(other.start - note.start) < 0.05
    && note.velocity < other.velocity * 0.75))
  kept.sort((a, b) => a.start - b.start || a.midi - b.midi)
  return { notes: kept, removed: raw.length - kept.length }
}

/** Puts a riff that came from a full song down to one line: the tune on top or the bass line. */
export function pickLine(raw: RawNote[], which: 'all' | 'top' | 'bottom'): RawNote[] {
  if (which === 'all') return raw
  const hits = onsetTimes(raw, 0.06)
  const sorted = [...raw].sort((a, b) => a.start - b.start)
  const chosen: RawNote[] = []
  for (const hit of hits) {
    const group = sorted.filter((note) => note.start >= hit.time - 0.001 && note.start < hit.time + 0.06)
    if (!group.length) continue
    chosen.push(group.reduce((best, note) => (which === 'top' ? note.midi > best.midi : note.midi < best.midi) ? note : best))
  }
  return chosen
}

const barsFor = (steps: number) => {
  const bars = Math.max(1, Math.ceil(steps / STEPS_PER_BAR))
  return bars <= 1 ? 1 : bars <= 2 ? 2 : bars <= 4 ? 4 : MAX_BARS
}

/**
 * The whole clean-up: strays out, tempo and grid found, notes moved onto the grid, key found and
 * off-key slips fixed, then the riff trimmed to 1, 2, 4 or 8 bars.
 */
export function cleanUp(raw: RawNote[], options: CleanOptions = {}): CleanResult {
  const changes: string[] = []
  const { notes, removed } = removeStrays(raw)
  if (!notes.length) throw new Error('I couldn\'t hear any notes in that. Try playing a little louder, closer to the mic.')
  if (removed) changes.push(`Removed ${removed} stray ${removed === 1 ? 'note' : 'notes'} (string noise, overtones, blips)`)

  const tempo = estimateRiffTempo(notes)
  const bpm = options.bpm ?? tempo.bpm
  const stepSeconds = 60 / bpm / 4
  const offset = options.bpm ? notes[0].start : tempo.offset

  let moved = 0
  let gridNotes: RiffNote[] = notes.map((note) => {
    const exact = (note.start - offset) / stepSeconds
    const step = Math.max(0, Math.round(exact))
    if (Math.abs(exact - step) > 0.18) moved += 1
    const length = Math.max(1, Math.round(note.duration / stepSeconds))
    return { midi: Math.round(note.midi), step, length, velocity: clamp(note.velocity, 0.05, 1) }
  })
  if (moved) changes.push(`Moved ${moved} ${moved === 1 ? 'note' : 'notes'} onto the beat`)

  // Two of the same note on the same step: keep the louder. Overlapping same notes: cut the first short.
  gridNotes.sort((a, b) => a.step - b.step || a.midi - b.midi || b.velocity - a.velocity)
  gridNotes = gridNotes.filter((note, index, all) => !(index > 0 && all[index - 1].step === note.step && all[index - 1].midi === note.midi))
  for (const note of gridNotes) {
    const next = gridNotes.find((other) => other.midi === note.midi && other.step > note.step)
    if (next && note.step + note.length > next.step) note.length = Math.max(1, next.step - note.step)
  }

  // Start the riff on the downbeat.
  const first = Math.min(...gridNotes.map((note) => note.step))
  const shift = first - mod(first, 4)
  gridNotes = gridNotes.map((note) => ({ ...note, step: note.step - shift }))

  const end = Math.max(...gridNotes.map((note) => note.step + Math.min(note.length, 4)))
  const bars = barsFor(end)
  const cut = gridNotes.filter((note) => note.step >= bars * STEPS_PER_BAR).length
  gridNotes = gridNotes.filter((note) => note.step < bars * STEPS_PER_BAR)
  for (const note of gridNotes) note.length = Math.min(note.length, bars * STEPS_PER_BAR - note.step)
  if (cut) changes.push(`Kept the first ${bars} bars (${cut} later ${cut === 1 ? 'note' : 'notes'} left out)`)

  const key = options.root !== undefined && options.scale
    ? { root: options.root, scale: options.scale }
    : detectKey(gridNotes.map((note) => ({ midi: note.midi, weight: note.length * note.velocity })))

  if (options.fixKey !== false) {
    let fixed = 0
    const counts = new Map<number, number>()
    for (const note of gridNotes) counts.set(mod(note.midi, 12), (counts.get(mod(note.midi, 12)) ?? 0) + 1)
    gridNotes = gridNotes.map((note) => {
      if (inScale(note.midi, key.root, key.scale)) return note
      // A note played on purpose usually comes back; a slip happens once and is short.
      const deliberate = (counts.get(mod(note.midi, 12)) ?? 0) >= 3 || note.length >= 4
      if (deliberate) return note
      fixed += 1
      return { ...note, midi: snapToScale(note.midi, key.root, key.scale) }
    })
    if (fixed) changes.push(`Fixed ${fixed} off-key ${fixed === 1 ? 'note' : 'notes'}`)
  }

  const riff: Riff = { notes: sortNotes(gridNotes), bpm: Math.round(bpm), root: key.root, scale: key.scale, bars }
  return { riff, changes, tempoConfidence: options.bpm ? 1 : tempo.confidence }
}

export function sortNotes(notes: RiffNote[]): RiffNote[] {
  return [...notes].sort((a, b) => a.step - b.step || a.midi - b.midi)
}

export const riffSteps = (riff: Riff) => riff.bars * STEPS_PER_BAR

/** Back to seconds, for playback and MIDI files. */
export function riffToTimes(riff: Riff): RawNote[] {
  const step = 60 / riff.bpm / 4
  return riff.notes.map((note) => ({ midi: note.midi, start: note.step * step, duration: note.length * step, velocity: note.velocity }))
}

/** Halves or doubles how the grid is counted (when the tempo came out at double or half speed). */
export function regrid(riff: Riff, factor: 0.5 | 2): Riff {
  const bpm = Math.round(riff.bpm * factor)
  const notes = riff.notes.map((note) => ({ ...note, step: Math.round(note.step * factor), length: Math.max(1, Math.round(note.length * factor)) }))
  const end = Math.max(1, ...notes.map((note) => note.step + 1))
  const bars = barsFor(end)
  return { ...riff, bpm, bars, notes: sortNotes(notes.filter((note) => note.step < bars * STEPS_PER_BAR)) }
}

/** Is this a bass line? Most notes below the guitar's low E (or so). */
export function soundsLikeBass(riff: Riff): boolean {
  if (!riff.notes.length) return false
  const sorted = riff.notes.map((note) => note.midi).sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)] < 43
}
