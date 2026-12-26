/**
 * What the stems do over time, for everything on screen that moves with the music. Worked out once when a
 * song opens, 50 values a second, each from 0 to 1.
 */
export interface Feel { singer: Float32Array; kick: Float32Array; bass: Float32Array; band: Float32Array }
export const FEEL_RATE = 50

/** Loudness over time, scaled so the loud parts reach 1. `under` keeps only what's below that many hertz. */
export function loudnessOf(samples: Float32Array | undefined, sampleRate: number, under?: number): Float32Array {
  if (!samples?.length) return new Float32Array(0)
  const size = Math.round(sampleRate / FEEL_RATE), out = new Float32Array(Math.ceil(samples.length / size))
  const pull = under ? 1 - Math.exp((-2 * Math.PI * under) / sampleRate) : 1
  let low = 0, lower = 0
  for (let slot = 0; slot < out.length; slot++) {
    let sum = 0, count = 0
    for (let i = slot * size; i < Math.min(samples.length, (slot + 1) * size); i++) {
      if (under) { low += pull * (samples[i] - low); lower += pull * (low - lower) } else lower = samples[i]
      sum += lower * lower; count++
    }
    out[slot] = Math.sqrt(sum / Math.max(1, count))
  }
  const loud = Float32Array.from(out).sort()[Math.floor(out.length * 0.98)]
  if (loud < 1e-4) return out.fill(0)
  for (let slot = 0; slot < out.length; slot++) out[slot] = Math.min(1, out[slot] / loud)
  return out
}

/** Only the hits: a jump in loudness, which then dies away. */
export function hitsOf(level: Float32Array): Float32Array {
  const out = new Float32Array(level.length)
  for (let slot = 1; slot < level.length; slot++) {
    const jump = level[slot] - Math.max(level[slot - 1], level[slot - 2] ?? 0)
    out[slot] = Math.max(out[slot - 1] * 0.82, jump > 0.22 ? Math.min(1, level[slot]) : 0)
  }
  return out
}

/** The value at a moment, smoothed between slots. */
export function feelAt(values: Float32Array | undefined, seconds: number): number {
  if (!values?.length) return 0
  const place = Math.max(0, seconds * FEEL_RATE - 0.5), slot = Math.floor(place)
  return (values[slot] ?? 0) * (1 - place + slot) + (values[slot + 1] ?? 0) * (place - slot)
}

/** Loudness in equal steps along the whole song, for its map. */
export function shapeOf(level: Float32Array, steps: number): number[] {
  const each = level.length / steps
  const raw = Array.from({ length: steps }, (_, step) => { let sum = 0, n = 0; for (let i = Math.floor(step * each); i < Math.max(Math.floor(step * each) + 1, (step + 1) * each); i++) { sum += (level[i] ?? 0) ** 2; n++ } return Math.sqrt(sum / Math.max(1, n)) })
  // Finished songs are loud all the way through, so what's drawn is the difference between the quiet and loud parts.
  const sorted = [...raw].sort((a, b) => a - b), top = Math.max(sorted.at(-1) ?? 0, 1e-6), low = Math.min(sorted[Math.floor(sorted.length * 0.08)] ?? 0, top * 0.8)
  return raw.map((value) => (value <= 0 ? 0 : Math.max(0.08, 0.2 + 0.8 * ((value - low) / (top - low)))))
}
