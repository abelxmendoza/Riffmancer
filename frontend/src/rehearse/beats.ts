import { yin } from '../studio/tune/pitch'
import type { TimedNote } from './parts'

/**
 * Where the beats fall, tracked through the song so it can speed up or slow down, and the bar lines.
 * Beat tracking by dynamic programming: each beat wants a strong hit and a steady gap from the last.
 */

/** Hop between measurements, in seconds. */
export const HOP = 0.01

/** How much each moment's loudness jumps, in low, middle and high bands, and how loud the upper two are (log power). */
export function onsetBands(samples: Float32Array, sampleRate: number): { low: Float32Array; mid: Float32Array; high: Float32Array; ringMid: Float32Array; ringHigh: Float32Array } {
  // Exact edges: a rounded hop would drift by half a beat over a whole song.
  const edge = (frame: number) => Math.round(frame * HOP * sampleRate)
  const hop = HOP * sampleRate
  const count = Math.floor(samples.length / hop)
  const coefficient = (hz: number) => 1 - Math.exp((-2 * Math.PI * hz) / sampleRate)
  const [a, b, c] = [coefficient(130), coefficient(1800), coefficient(6500)]
  let l1 = 0, l2 = 0, m1 = 0, h1 = 0
  const energy = [new Float32Array(count), new Float32Array(count), new Float32Array(count)]
  for (let frame = 0; frame < count; frame++) {
    let low = 0, mid = 0, high = 0
    for (let i = edge(frame); i < Math.min(samples.length, edge(frame + 1)); i++) {
      const x = samples[i]
      l1 += a * (x - l1); l2 += a * (l1 - l2)
      m1 += b * (x - m1); h1 += c * (x - h1)
      low += l2 * l2
      mid += (m1 - l1) ** 2
      high += (x - h1) ** 2
    }
    energy[0][frame] = Math.log10(1e-7 + low / hop)
    energy[1][frame] = Math.log10(1e-7 + mid / hop)
    energy[2][frame] = Math.log10(1e-7 + high / hop)
  }
  const jump = (band: Float32Array) => band.map((value, index) => (index < 2 ? 0 : Math.max(0, value - Math.min(band[index - 1], band[index - 2]))))
  return { low: jump(energy[0]), mid: jump(energy[1]), high: jump(energy[2]), ringMid: energy[1], ringHigh: energy[2] }
}

export function trackBeats(onsets: Float32Array, bpm: number): number[] {
  const gap = 60 / bpm / HOP
  const count = onsets.length
  let sum = 0
  for (const value of onsets) sum += value * value
  const scale = 1 / Math.max(1e-6, Math.sqrt(sum / Math.max(1, count)))
  const score = new Float32Array(count)
  const from = new Int32Array(count).fill(-1)
  for (let t = 0; t < count; t++) {
    let best = 0
    for (let back = Math.max(0, Math.round(t - gap * 1.25)); back <= t - gap * 0.8; back++) {
      const value = score[back] - 90 * Math.log((t - back) / gap) ** 2
      if (value > best) { best = value; from[t] = back }
    }
    score[t] = Math.min(4, onsets[t] * scale) + best
  }
  let end = count - 1
  for (let t = Math.max(0, count - Math.ceil(gap * 1.5)); t < count; t++) if (score[t] > score[end]) end = t
  const beats: number[] = []
  for (let t = end; t >= 0; t = from[t]) beats.push(t * HOP)
  return beats.reverse()
}

/** The bass note under each beat, quickly: enough to hear where it changes, not to read the line. */
export function bassUnderBeats(samples: Float32Array, sampleRate: number, beats: readonly number[]): TimedNote[] {
  const factor = Math.max(1, Math.round(sampleRate / 4000))
  const rate = sampleRate / factor
  const size = Math.round(rate * 0.18)
  const found: TimedNote[] = []
  beats.forEach((time, index) => {
    // Between the beat and the next one: a gallop often leaves the beat itself empty.
    const start = Math.round((time + 0.12) * sampleRate)
    const frame = new Float32Array(size)
    let power = 0
    for (let i = 0; i < size; i++) {
      let sum = 0
      for (let k = 0; k < factor; k++) sum += samples[start + i * factor + k] ?? 0
      frame[i] = sum / factor
      power += frame[i] * frame[i]
    }
    const hz = power / size > 1e-6 ? yin(frame, rate, 0, size, { minHz: 28, maxHz: 220 }) : 0
    // Octave slips don't matter here, so fold them away.
    if (hz > 0) found.push({ start: time, end: beats[index + 1] ?? time + 0.5, midi: Math.round(69 + 12 * Math.log2(hz / 440)) % 12, velocity: 1 })
  })
  return found
}

/** Which of four beats is the "one": where the low end and the bass notes change most. */
export function findDownbeat(beats: readonly number[], low: Float32Array, bass: readonly TimedNote[] = [], snares: readonly number[] = [], perBar = 4): number {
  const votes = new Array<number>(perBar).fill(0)
  beats.forEach((time, index) => {
    const at = Math.round(time / HOP)
    let hit = 0
    for (let i = Math.max(0, at - 2); i <= Math.min(low.length - 1, at + 3); i++) hit = Math.max(hit, low[i])
    votes[index % perBar] += hit * 0.5
  })
  bass.forEach((note, index) => {
    if (!index || bass[index - 1].midi === note.midi) return
    let near = 0
    while (near + 1 < beats.length && Math.abs(beats[near + 1] - note.start) < Math.abs(beats[near] - note.start)) near++
    if (beats.length && Math.abs(beats[near] - note.start) < 0.07) votes[near % perBar] += 2
  })
  // Snares sit on two and four, so the one is a beat without them.
  if (snares.length >= 8) {
    const on = new Array<number>(perBar).fill(0)
    for (const time of snares) {
      let near = 0, low2 = 0, high = beats.length - 1
      while (low2 <= high) { const middle = (low2 + high) >> 1; if (beats[middle] <= time) { near = middle; low2 = middle + 1 } else high = middle - 1 }
      if (near + 1 < beats.length && beats[near + 1] - time < time - beats[near]) near++
      if (Math.abs(beats[near] - time) < 0.07) on[near % perBar]++
    }
    const most = Math.max(...votes, 1)
    votes.forEach((_, index) => { votes[index] -= most * 1.5 * (on[index] / Math.max(...on, 1)) })
  }
  return votes.indexOf(Math.max(...votes))
}

/** A time as a step on the grid, 4 steps to a beat, counted from the first bar line. */
export function stepOf(time: number, beats: readonly number[], downbeat: number): number {
  if (beats.length < 2) return 0
  let low = 0, high = beats.length - 1
  while (low < high) { const middle = (low + high + 1) >> 1; if (beats[middle] <= time + 0.03) low = middle; else high = middle - 1 }
  const next = beats[low + 1] ?? beats[low] + (beats[low] - beats[low - 1])
  return Math.round((low + (time - beats[low]) / (next - beats[low]) - downbeat) * 4)
}
