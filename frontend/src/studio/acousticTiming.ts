import { fft } from './analysis/fft'

export interface Onset { at: number; strength: number }

/** Positive log-spectral flux on 32 ms windows, sampled every 10 ms.
 * Local peak thresholds suppress steady vowels and modest vibrato. These are
 * acoustic attacks, not word identities, and must not create lyric anchors.
 */
export function acousticOnsets(samples: Float32Array, rate: number): Onset[] {
  if (!Number.isFinite(rate) || rate < 8000 || !samples.length) return []
  const size = 512, hop = Math.round(rate * 0.01)
  const frames = Math.ceil(samples.length / hop)
  const flux = new Float32Array(frames)
  const re = new Float64Array(size), im = new Float64Array(size)
  const previous = new Float64Array(size / 2)
  const window = Float64Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / size))
  for (let f = 0; f < frames; f++) {
    // Causal window. Its centre is the reported feature time.
    const start = f * hop - size
    for (let i = 0; i < size; i++) { re[i] = (samples[start + i] ?? 0) * window[i]; im[i] = 0 }
    fft(re, im)
    let change = 0
    for (let k = 2; k < size / 2; k++) {
      const magnitude = Math.log1p(Math.hypot(re[k], im[k]) * 4)
      change += Math.max(0, magnitude - previous[k])
      previous[k] = magnitude
    }
    flux[f] = change / (size / 2 - 2)
  }
  const peaks: Onset[] = []
  for (let f = 1; f + 1 < frames; f++) {
    if (flux[f] < flux[f - 1] || flux[f] <= flux[f + 1] || flux[f] < 0.025) continue
    const local = flux.subarray(Math.max(0, f - 20), Math.min(frames, f + 21))
    const mean = local.reduce((a, b) => a + b, 0) / local.length
    if (flux[f] < mean * 2.2) continue
    const at = Math.max(0, (f * hop - size / 2) / rate)
    const prior = peaks.at(-1)
    if (prior && at - prior.at < 0.08) {
      if (flux[f] > prior.strength) peaks[peaks.length - 1] = { at, strength: flux[f] }
    } else peaks.push({ at, strength: flux[f] })
  }
  return peaks
}

/** Nudge a word only to a nearby, unambiguous acoustic attack. */
export function refineWordStart(at: number, onsets: readonly Onset[]): number {
  const nearby = onsets.filter(onset => Math.abs(onset.at - at) <= 0.06)
    .sort((a, b) => Math.abs(a.at - at) - Math.abs(b.at - at))
  if (!nearby.length || (nearby[1] && Math.abs(nearby[1].at - at) - Math.abs(nearby[0].at - at) < 0.025)) return at
  return nearby[0].at
}
