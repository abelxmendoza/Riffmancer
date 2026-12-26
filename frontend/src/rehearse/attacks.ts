import { makeFft } from '../studio/analysis/fft'
import type { TimedNote } from './parts'

/**
 * The note finder hears one strum as several notes starting a moment apart, and hears a ringing chord start
 * again and again. The stem itself says when something was really played: its sound jumps. Notes are lined
 * up with those jumps, so a chord is written as one chord.
 */

const SIZE = 2048
const LANES = 48

/** When something is struck, in seconds: jumps in loudness across many pitches at once. */
export async function findAttacks(samples: Float32Array, sampleRate: number): Promise<number[]> {
  const hop = Math.round(sampleRate / 100), count = Math.floor(samples.length / hop)
  if (count < 20) return []
  const run = makeFft(SIZE)
  const shape = Float64Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / SIZE))
  // Lanes an equal musical distance apart, from 80 Hz to 10 kHz.
  const lane = Int16Array.from({ length: SIZE / 2 }, (_, bin) => { const hz = (bin * sampleRate) / SIZE; return hz < 80 || hz > 10000 ? -1 : Math.min(LANES - 1, Math.floor((Math.log(hz / 80) / Math.log(125)) * LANES)) })
  const re = new Float64Array(SIZE), im = new Float64Array(SIZE)
  const past = [new Float64Array(LANES), new Float64Array(LANES), new Float64Array(LANES)]
  const jump = new Float32Array(count), level = new Float32Array(count)
  let loudest = 1e-9
  for (let i = 0; i < samples.length; i += 7) loudest = Math.max(loudest, Math.abs(samples[i]))
  const floor = (loudest * SIZE * 0.0004) ** 2
  let rested = performance.now()
  for (let frame = 0; frame < count; frame++) {
    // Lets the page breathe: a song takes a second or so.
    if (performance.now() - rested > 120) { await new Promise((resolve) => setTimeout(resolve)); rested = performance.now() }
    const from = frame * hop - SIZE / 2
    for (let i = 0; i < SIZE; i++) { re[i] = (samples[from + i] ?? 0) * shape[i]; im[i] = 0 }
    run(re, im)
    const now = new Float64Array(LANES)
    for (let bin = 1; bin < SIZE / 2; bin++) if (lane[bin] >= 0) now[lane[bin]] += re[bin] ** 2 + im[bin] ** 2
    let sum = 0, power = 0
    for (let i = Math.max(0, frame * hop); i < Math.min(samples.length, (frame + 1) * hop); i++) power += samples[i] ** 2
    level[frame] = Math.sqrt(power / hop)
    for (let i = 0; i < LANES; i++) { now[i] = Math.log10(floor + now[i]); sum += Math.max(0, now[i] - Math.max(past[0][i], past[1][i])) }
    past[0] = past[1]; past[1] = past[2]; past[2] = now
    jump[frame] = sum / LANES
  }
  const usual = [...jump].filter((value) => value > 0.02).sort((x, y) => x - y)
  const big = usual[Math.floor(usual.length * 0.95)] ?? 1
  const loud = [...level].sort((x, y) => x - y)[Math.floor(count * 0.97)]
  const found: number[] = []
  for (let i = 3; i < count - 3; i++) {
    let top = true, around = 0, n = 0
    for (let j = i - 3; j <= i + 3; j++) if (jump[j] > jump[i]) top = false
    if (!top || jump[i] === jump[i - 1]) continue
    for (let j = Math.max(0, i - 12); j <= Math.min(count - 1, i + 8); j++) { around += jump[j]; n++ }
    // Clearly above what's around it, and not in the near-silence other instruments leak into.
    if (jump[i] > around / n + big * 0.28 && Math.max(...level.subarray(i, i + 8)) > loud * 0.08) found.push(i / 100)
  }
  return found
}

/** How loud one pitch and its octave are in a short slice. */
function loudness(samples: Float32Array, from: number, length: number, rate: number, midi: number): number {
  let sum = 0
  for (const pitch of [midi, midi + 12]) {
    const turn = 2 * Math.cos((2 * Math.PI * 440 * 2 ** ((pitch - 69) / 12)) / rate)
    let one = 0, two = 0
    for (let i = 0; i < length; i++) { const next = (samples[from + i] ?? 0) * Math.sin((Math.PI * i) / length) ** 2 + turn * one - two; two = one; one = next }
    sum += Math.sqrt(Math.max(0, one * one + two * two - turn * one * two))
  }
  return sum
}

function last<T>(list: readonly T[], fits: (item: T) => boolean): T | undefined {
  for (let i = list.length - 1; i >= 0; i--) if (fits(list[i])) return list[i]
  return undefined
}

/** Lines notes up with what was really struck: one start for a chord, and a new start for each time it's struck again. */
export function lineUp(notes: readonly TimedNote[], attacks: readonly number[], samples: Float32Array, rate: number): TimedNote[] {
  const out: TimedNote[] = []
  const add = (note: TimedNote) => {
    const same = last(out, (other) => other.midi === note.midi)
    if (same && Math.abs(same.start - note.start) < 0.03) { same.end = Math.max(same.end, note.end); same.velocity = Math.max(same.velocity, note.velocity) } else out.push({ ...note })
  }
  for (const note of [...notes].sort((x, y) => x.start - y.start)) {
    let near = -1
    for (let i = 0; i < attacks.length; i++) if (note.start >= attacks[i] - 0.06 && note.start <= attacks[i] + 0.1 && (near < 0 || Math.abs(attacks[i] - note.start) < Math.abs(attacks[near] - note.start))) near = i
    if (near >= 0) { add({ ...note, start: attacks[near] }); continue }
    // Nothing was struck here: it's the same note still ringing, a chord tone heard late, or a soft change.
    const ringing = last(out, (other) => other.midi === note.midi && other.end > note.start - 0.15)
    if (ringing) { ringing.end = Math.max(ringing.end, note.end); continue }
    const before = last(attacks, (time) => time < note.start)
    if (before !== undefined && note.start - before < 0.3) { add({ ...note, start: before }); continue }
    const soft = out.at(-1)
    if (note.end - note.start >= 0.12) add({ ...note, start: soft && note.start - soft.start < 0.09 ? soft.start : note.start })
  }
  const slice = Math.round(rate * 0.07)
  const struck = out.flatMap((note) => {
    const pieces: TimedNote[] = []
    let now = { ...note }
    for (const time of attacks) {
      if (time < now.start + 0.08 || time > note.end - 0.06) continue
      const at = Math.round(time * rate)
      if (loudness(samples, at + Math.round(rate * 0.01), slice, rate, note.midi) < 1.3 * loudness(samples, at - slice - Math.round(rate * 0.01), slice, rate, note.midi)) continue
      pieces.push({ ...now, end: time }); now = { ...note, start: time }
    }
    return [...pieces, now]
  })
  return struck.sort((x, y) => x.start - y.start || x.midi - y.midi)
    .filter((note, index, all) => !all.slice(Math.max(0, index - 12), index).some((other) => other.midi === note.midi && Math.abs(other.start - note.start) < 0.03))
}
