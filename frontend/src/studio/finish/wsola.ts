import { warped, type WarpPoint } from './align'

/**
 * Bends a voice's timing and pitch: WSOLA (Verhelst and Hansen, 1993), after the MIT-licensed audiotsm
 * (Copyright 2017 Muges, github.com/Muges/audiotsm), with a timing map instead of one fixed speed and
 * pieces that can be read a touch faster or slower to move their pitch. It lays short pieces of the
 * real recording back down, each picked so its wave carries on from the last. It never has to know the
 * note, so grit, screams and breath go through it as well as clean singing does.
 */
export function stretchVoice(samples: Float32Array, sampleRate: number, points: readonly WarpPoint[], length = samples.length, /** Pitch change at an output time: 1 is none, 2 an octave up. */ ratio?: (seconds: number) => number): Float32Array<ArrayBuffer> {
  const half = Math.round(sampleRate * 0.0125)
  const size = half * 2
  // Enough to find the next cycle of a voice as low as 80 Hz.
  const search = Math.round(sampleRate * 0.0065)
  const out = new Float32Array(length)
  const window = Float32Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size))
  const read = (at: number) => {
    const low = Math.floor(at), t = at - low
    const b = samples[low] ?? 0
    if (t < 1e-6) return b
    // Four-point curve: keeps the top end that a straight line between samples would dull.
    const a = samples[low - 1] ?? 0, c = samples[low + 1] ?? 0, d = samples[low + 2] ?? 0
    return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
  }
  const target = new Float32Array(size)
  // Positions are the middle of each piece.
  let previous = 0
  let speed = 1
  let straight = false
  for (let at = 0; at - half < length; at += half) {
    const next = ratio ? Math.max(0.7, Math.min(1.4, ratio(at / sampleRate))) : 1
    const wanted = Math.round(warped(points, at / sampleRate) * sampleRate)
    const follow = previous + half * speed
    let from = follow
    if (!at) from = wanted
    else if (Math.abs(wanted - follow) > sampleRate * (straight ? 0.004 : 0.0015)) {
      for (let i = 0; i < size; i += 2) target[i] = read(follow + (i - half) * next)
      let best = -Infinity
      const score = (middle: number, step: number) => {
        let cross = 0, power = 1e-9
        for (let i = 0; i < size; i += step) { const x = samples[Math.round(middle + (i - half) * next)] ?? 0; cross += x * target[i]; power += x * x }
        return cross / Math.sqrt(power)
      }
      let near = wanted
      for (let shift = -search; shift <= search; shift += 6) { const value = score(wanted + shift, 6); if (value > best) { best = value; near = wanted + shift } }
      best = -Infinity
      for (let candidate = near - 6; candidate <= near + 6; candidate++) { const value = score(candidate, 2); if (value > best) { best = value; from = candidate } }
      straight = false
    } else straight = true
    for (let i = 0; i < size; i++) { const to = at - half + i; if (to >= 0 && to < length) out[to] += read(from + (i - half) * next) * window[i] }
    previous = from
    speed = next
  }
  return out
}
