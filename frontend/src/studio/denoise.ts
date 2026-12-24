import { fft } from './analysis/vocalMatch'

/**
 * Takes steady background noise (hiss, hum, a fan) out of a recorded voice. It learns the noise from
 * the quietest moments of the take itself, then turns each frequency down only while the voice isn't
 * using it. Made for singing: speech denoisers mistake held notes for noise.
 */

const SIZE = 2048
const HOP = SIZE / 4
/** Never silence a frequency completely: a little room left in sounds natural, holes sound watery. */
const FLOOR = 0.08

export function denoise(samples: Float32Array, sampleRate: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(samples.length)
  const frames = Math.floor((samples.length - SIZE) / HOP) + 1
  const quietFrames = Math.round((0.4 * sampleRate) / HOP)
  if (frames < quietFrames * 2) { out.set(samples); return out }
  const window = Float64Array.from({ length: SIZE }, (_, i) => Math.sin((Math.PI * (i + 0.5)) / SIZE))
  const bins = SIZE / 2 + 1
  const re = new Float64Array(SIZE), im = new Float64Array(SIZE)
  const load = (frame: number) => { for (let i = 0; i < SIZE; i++) { re[i] = samples[frame * HOP + i] * window[i]; im[i] = 0 } fft(re, im) }

  // The noise: the quietest frames that aren't digital silence (a punched-in take can have gaps).
  const levels = Array.from({ length: frames }, (_, frame) => { let sum = 0; for (let i = 0; i < SIZE; i += 2) sum += samples[frame * HOP + i] ** 2; return { frame, sum } }).filter(({ sum }) => sum > 1e-9).sort((a, b) => a.sum - b.sum)
  const quiet = levels.slice(0, Math.max(quietFrames, Math.floor(levels.length * 0.06)))
  if (quiet.length < quietFrames) { out.set(samples); return out }
  const noise = new Float64Array(bins)
  for (const { frame } of quiet) { load(frame); for (let k = 0; k < bins; k++) noise[k] += (re[k] ** 2 + im[k] ** 2) / quiet.length }

  const gain = new Float64Array(bins).fill(1)
  const clean = new Float64Array(bins)
  const smooth = new Float64Array(bins)
  const weight = new Float32Array(samples.length)
  for (let frame = 0; frame < frames; frame++) {
    load(frame)
    for (let k = 0; k < bins; k++) {
      const power = re[k] ** 2 + im[k] ** 2
      // Decision-directed estimate (Ephraim and Malah): leans on the last frame, so it doesn't warble.
      const now = Math.max(0, power / (noise[k] * 1.6 + 1e-20) - 1)
      const signal = 0.92 * (clean[k] / (noise[k] * 1.6 + 1e-20)) + 0.08 * now
      gain[k] = Math.max(FLOOR, signal / (1 + signal), now > 6 ? now / (1 + now) : 0)
      clean[k] = gain[k] ** 2 * power
    }
    for (let k = 0; k < bins; k++) smooth[k] = (gain[Math.max(0, k - 1)] + 2 * gain[k] + gain[Math.min(bins - 1, k + 1)]) / 4
    for (let k = 0; k < SIZE; k++) { const g = smooth[k < bins ? k : SIZE - k]; re[k] *= g; im[k] *= -g }
    // The forward transform of the conjugate is the inverse, give or take the scale.
    fft(re, im)
    for (let i = 0; i < SIZE; i++) { out[frame * HOP + i] += (re[i] / SIZE) * window[i]; weight[frame * HOP + i] += window[i] ** 2 }
  }
  for (let i = 0; i < out.length; i++) out[i] = weight[i] > 0.5 ? out[i] / weight[i] : samples[i] * FLOOR
  return out
}
