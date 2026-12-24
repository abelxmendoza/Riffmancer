import { fft } from '../analysis/vocalMatch'
import type { LineWindow } from '../bestLines'

/**
 * Lines a recorded voice up with a guide singer. Two people singing the same words make the same
 * vowels and consonants at slightly different moments; dynamic time warping (Sakoe and Chiba, 1978)
 * finds which moment of one belongs to which moment of the other. Pure.
 */

export const ALIGN_STEP = 0.02
const BANDS = 16
/** Same words by different voices come in under this; unrelated singing sits around 0.78 and up. */
const LIMIT = 0.72
const SIZE = 1024

export interface Prints { /** BANDS + 2 numbers per ALIGN_STEP. */ frames: Float32Array; width: number; count: number; /** Loudness in dB per frame. */ level: Float32Array }

const mel = (hz: number) => 2595 * Math.log10(1 + hz / 700)
const unmel = (value: number) => 700 * (10 ** (value / 2595) - 1)

/** What the voice sounds like every 20 ms: the shape of its spectrum, whoever is singing, plus how it's changing. */
export function soundPrints(samples: Float32Array, sampleRate: number): Prints {
  const hop = ALIGN_STEP * sampleRate
  const count = Math.max(0, Math.floor(samples.length / hop))
  const width = BANDS + 2
  const frames = new Float32Array(count * width)
  const level = new Float32Array(count).fill(-90)
  const span = Math.max(1, Math.round(sampleRate / 24000))
  const rate = sampleRate / span
  const edges = Array.from({ length: BANDS + 2 }, (_, i) => Math.round((unmel(mel(150) + ((mel(7500) - mel(150)) * i) / (BANDS + 1)) / rate) * SIZE))
  const re = new Float64Array(SIZE), im = new Float64Array(SIZE)
  const window = Float64Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE))
  for (let f = 0; f < count; f++) {
    const start = Math.round(f * hop) - (SIZE * span) / 2
    let sum = 0
    for (let i = 0; i < SIZE; i++) {
      let value = 0
      for (let k = 0; k < span; k++) value += samples[start + i * span + k] ?? 0
      re[i] = (value / span) * window[i]; im[i] = 0
      sum += re[i] ** 2
    }
    level[f] = 10 * Math.log10(sum / SIZE + 1e-9)
    if (level[f] < -75) { frames.fill(-9, f * width, f * width + BANDS); continue }
    fft(re, im)
    for (let b = 0; b < BANDS; b++) {
      let energy = 0, weight = 0
      for (let k = edges[b]; k <= edges[b + 2]; k++) {
        const w = k <= edges[b + 1] ? (k - edges[b] + 1) / (edges[b + 1] - edges[b] + 1) : (edges[b + 2] - k + 1) / (edges[b + 2] - edges[b + 1] + 1)
        energy += (re[k] ** 2 + im[k] ** 2) * w; weight += w
      }
      frames[f * width + b] = Math.log10(energy / weight + 1e-9)
    }
  }
  return { frames, width, count, level }
}

/** One stretch of prints with this voice's own colour and loudness taken out, so two singers compare. */
function normal(prints: Prints, from: number, to: number): { rows: Float32Array; count: number; voiced: Uint8Array } {
  const count = Math.max(0, to - from)
  const rows = new Float32Array(count * prints.width)
  const voiced = new Uint8Array(count)
  let top = -90
  for (let f = 0; f < count; f++) top = Math.max(top, prints.level[from + f] ?? -90)
  const mean = new Float64Array(BANDS), spread = new Float64Array(BANDS)
  let used = 0
  const at = (f: number, b: number) => prints.frames[(from + f) * prints.width + b] ?? -9
  for (let f = 0; f < count; f++) {
    voiced[f] = (prints.level[from + f] ?? -90) > Math.max(-60, top - 32) ? 1 : 0
    if (!voiced[f]) continue
    used++
    for (let b = 0; b < BANDS; b++) mean[b] += at(f, b)
  }
  for (let b = 0; b < BANDS; b++) mean[b] /= Math.max(1, used)
  for (let f = 0; f < count; f++) if (voiced[f]) for (let b = 0; b < BANDS; b++) spread[b] += (at(f, b) - mean[b]) ** 2
  for (let b = 0; b < BANDS; b++) spread[b] = Math.sqrt(spread[b] / Math.max(1, used)) + 0.15
  for (let f = 0; f < count; f++) {
    if (voiced[f]) for (let b = 0; b < BANDS; b++) rows[f * prints.width + b] = Math.max(-2.5, Math.min(2.5, (at(f, b) - mean[b]) / spread[b]))
    // Loudness, and how fast it's changing: starts and stops of words count the most.
    const now = prints.level[from + f] ?? -90
    rows[f * prints.width + BANDS] = 2 * Math.max(-1, (now - top) / 32)
    rows[f * prints.width + BANDS + 1] = 3 * Math.max(-1, Math.min(1, (now - (prints.level[from + f - 3] ?? now)) / 24))
  }
  return { rows, count, voiced }
}

/**
 * How late (+) or early (-) the voice is against the guide through one line, every ALIGN_STEP from
 * `from`. Undefined when the two don't sound like the same line.
 */
export function lateness(guide: Prints, voice: Prints, from: number, to: number, reach: number): { offsets: Float32Array; start: number; /** How different the two sound along the best path: 0 is identical. */ level: number } | undefined {
  const band = Math.round(reach / ALIGN_STEP)
  const first = Math.max(0, Math.round(from / ALIGN_STEP))
  const last = Math.min(guide.count, Math.round(to / ALIGN_STEP))
  const g = normal(guide, first, last)
  const v = normal(voice, first - band, last + band)
  const sung = g.voiced.reduce((sum, value) => sum + value, 0)
  if (sung < 12 || v.voiced.reduce((sum, value) => sum + value, 0) < sung * 0.35) return undefined
  const wide = 2 * band + 1
  // cost[f][j]: guide frame f against voice frame f + j - band.
  const cost = (f: number, j: number) => {
    const a = f * guide.width, b = (f + j) * guide.width
    if (!g.voiced[f] && !v.voiced[f + j]) return 0.15
    let sum = 0
    for (let k = 0; k < guide.width; k++) sum += (g.rows[a + k] - v.rows[b + k]) ** 2
    return Math.sqrt(sum / guide.width)
  }
  let before = new Float64Array(wide)
  for (let j = 0; j < wide; j++) before[j] = cost(0, j) + 0.02 * Math.abs(j - band)
  const steps = new Int8Array(g.count * wide)
  let level = 0
  for (let f = 1; f < g.count; f++) {
    const now = new Float64Array(wide)
    for (let j = 0; j < wide; j++) {
      // Straight on is free. Skipping or repeating a moment costs a little, so the timing only bends for a reason.
      let best = before[j], step = 0
      if (j + 1 < wide && before[j + 1] + 0.22 < best) { best = before[j + 1] + 0.22; step = 1 }
      if (j > 0 && before[j - 1] + 0.22 < best) { best = before[j - 1] + 0.22; step = -1 }
      now[j] = best + cost(f, j)
      steps[f * wide + j] = step
    }
    before = now
  }
  let j = 0
  for (let i = 1; i < wide; i++) if (before[i] + 0.02 * Math.abs(i - band) < before[j] + 0.02 * Math.abs(j - band)) j = i
  level = before[j] / g.count
  if (level > LIMIT) return undefined
  const offsets = new Float32Array(g.count)
  for (let f = g.count - 1; f >= 0; f--) { offsets[f] = (j - band) * ALIGN_STEP; if (f) j += steps[f * wide + j] }
  return { offsets, start: first * ALIGN_STEP, level }
}

/** A point where the output at `at` plays the recording from `from`. */
export interface WarpPoint { at: number; from: number }

/** The fastest or slowest a voice is bent. Past this it starts to sound processed. */
const BEND = { min: 0.75, max: 1.3 }

/**
 * The timing for the whole song: each line slides and bends toward the guide by `strength` (0-1), and
 * the silence between lines takes up the difference.
 */
export function warpMap(guide: Prints, voice: Prints, lines: readonly LineWindow[], duration: number, strength: number, reach = 0.4): { points: WarpPoint[]; /** Average distance from the guide, seconds. */ before: number; after: number; lined: number } {
  const points: WarpPoint[] = [{ at: 0, from: 0 }]
  let before = 0, after = 0, frames = 0, lined = 0
  const push = (at: number, from: number) => {
    const last = points[points.length - 1]
    if (at - last.at < 0.03) return
    const span = at - last.at
    points.push({ at, from: Math.max(last.from + span * BEND.min, Math.min(last.from + span * BEND.max, from)) })
  }
  for (const line of lines) {
    const found = lateness(guide, voice, line.from - 0.1, line.to + 0.1, reach)
    if (!found) continue
    lined++
    const { offsets, start } = found
    // Steady it: single frames jump about, singing doesn't.
    const half = 6
    const steady = offsets.map((_, f) => { const near = [...offsets.subarray(Math.max(0, f - half), f + half + 1)].sort((a, b) => a - b); return near[near.length >> 1] })
    const smooth = steady.map((_, f) => { let sum = 0, n = 0; for (let i = Math.max(0, f - half); i <= Math.min(steady.length - 1, f + half); i++) { sum += steady[i]; n++ } return sum / n })
    // Hold the line's first offset through the breath before it.
    if (start - 0.25 > points[points.length - 1].at) push(start - 0.15, start - 0.15 + smooth[0] * strength)
    for (let f = 0; f < smooth.length; f += 5) push(start + f * ALIGN_STEP, start + f * ALIGN_STEP + smooth[f] * strength)
    for (const value of smooth) { before += Math.abs(value); after += Math.abs(value) * (1 - strength); frames++ }
  }
  const last = points[points.length - 1]
  // Back to the recording's own clock after the last line.
  if (duration - last.at > 0.5) push(Math.min(duration, last.at + Math.max(0.5, Math.abs(last.from - last.at) * 5)), Math.min(duration, last.at + Math.max(0.5, Math.abs(last.from - last.at) * 5)))
  return { points, before: frames ? before / frames : 0, after: frames ? after / frames : 0, lined }
}

/** Where in the recording the output at `at` comes from. */
export function warped(points: readonly WarpPoint[], at: number): number {
  let low = 0, high = points.length - 1
  if (!points.length) return at
  if (at >= points[high].at) return points[high].from + at - points[high].at
  while (high - low > 1) { const middle = (low + high) >> 1; if (points[middle].at <= at) low = middle; else high = middle }
  const a = points[low], b = points[high]
  return a.from + ((at - a.at) / Math.max(1e-6, b.at - a.at)) * (b.from - a.from)
}
