import type { VocalChain } from '../presets'
import { envelope, fft, phraseEnds } from './vocalMatch'

/**
 * Makes your vocal sound like the original singer's by trying, listening and adjusting: play your take
 * through the effects, compare it with the same lines sung by the original, change the effects, repeat.
 * The idea is inference-time optimization (Steinmetz et al., ST-ITO, 2024) with plain measurements in
 * place of a neural network, so it runs in the browser in seconds.
 */

/** Centres of the matching EQ, in Hz. */
export const MATCH_BANDS = [120, 250, 500, 1000, 2000, 3500, 6000, 10000]

export interface VoicePrint {
  /** Level of each band against the voice as a whole, in dB. */
  tone: number[]
  /** How far the louder moments stand above the ordinary ones, in dB: less when it's squashed. */
  punch: number
  /** How loud the tail is just after a line stops, against the line, in dB. Missing when no line stops. */
  tail?: number
  /** Loudness of the singing, in dB. */
  level: number
}

const db = (power: number) => 10 * Math.log10(Math.max(1e-12, power))
const at = (sorted: number[], share: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))]
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value))

export function voicePrint(samples: Float32Array, sampleRate: number): VoicePrint {
  const env = envelope(samples, sampleRate)
  const loud = at([...env].sort((a, b) => a - b), 0.95)
  const size = 4096, hop = 2048
  const power = new Float64Array(MATCH_BANDS.length)
  const re = new Float64Array(size), im = new Float64Array(size)
  const levels: number[] = []
  for (let start = 0; start + size <= samples.length; start += hop) {
    const middle = env[Math.min(env.length - 1, Math.floor((start + size / 2) / (sampleRate * 0.01)))]
    if (middle < loud - 22) continue
    levels.push(middle)
    for (let i = 0; i < size; i++) { re[i] = samples[start + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size)); im[i] = 0 }
    fft(re, im)
    for (let k = 1; k < size / 2; k++) {
      const hz = (k * sampleRate) / size
      // Split halfway between neighbours, on a musical scale.
      let band = 0
      while (band + 1 < MATCH_BANDS.length && hz > Math.sqrt(MATCH_BANDS[band] * MATCH_BANDS[band + 1])) band++
      power[band] += re[k] ** 2 + im[k] ** 2
    }
  }
  const total = power.reduce((sum, value) => sum + value, 0)
  const sorted = levels.sort((a, b) => a - b)
  const floor = Math.max(at([...env].sort((a, b) => a - b), 0.1), loud - 60)
  const tails = phraseEnds(env, floor).flatMap((end) => {
    const tail = env.slice(end.peakIndex + 15, end.peakIndex + 40)
    return tail.length < 10 ? [] : [tail.reduce((sum, value) => sum + value, 0) / tail.length - end.peak]
  }).sort((a, b) => a - b)
  return {
    tone: [...power].map((value) => db(value / Math.max(1e-20, total))),
    punch: sorted.length ? at(sorted, 0.9) - at(sorted, 0.35) : 0,
    tail: tails.length >= 2 ? at(tails, 0.5) : undefined,
    level: sorted.length ? db(sorted.reduce((sum, value) => sum + 10 ** (value / 10), 0) / sorted.length) : -120,
  }
}

/** How different two voices sound, in dB: 0 is the same, 2 or 3 is close. */
export function voiceDistance(a: VoicePrint, b: VoicePrint): number {
  // Bands with nothing in them on the original say little, so they count for less.
  const weight = b.tone.map((value) => clamp((value + 55) / 30, 0.15, 1))
  const tone = Math.sqrt(a.tone.reduce((sum, value, i) => sum + weight[i] * (value - b.tone[i]) ** 2, 0) / weight.reduce((x, y) => x + y, 0))
  const tail = a.tail !== undefined && b.tail !== undefined ? Math.abs(a.tail - b.tail) : 0
  return tone + 0.2 * Math.abs(a.punch - b.punch) + 0.15 * tail
}

export interface SingerMatch { chain: VocalChain; before: number; after: number; /** How much louder or quieter the match made it, in dB. */ level: number }

/**
 * Works the effects toward the original singer. `render` plays your dry take through a chain and
 * gives back what comes out.
 */
export async function matchSinger(original: VoicePrint, chain: VocalChain, sampleRate: number, render: (chain: VocalChain) => Promise<Float32Array>, rounds = 5): Promise<SingerMatch> {
  let now: VocalChain = { ...chain, low: 0, mid: 0, high: 0, match: chain.match ?? MATCH_BANDS.map(() => 0) }
  let heard = voicePrint(await render(chain), sampleRate)
  const before = voiceDistance(heard, original)
  let best = { chain, distance: before, heard }
  heard = voicePrint(await render(now), sampleRate)
  for (let round = 0; round < rounds; round++) {
    const distance = voiceDistance(heard, original)
    if (distance < best.distance) best = { chain: now, distance, heard }
    const next: VocalChain = { ...now }
    next.match = now.match!.map((gain, band) => {
      const off = original.tone[band] - heard.tone[band]
      // Bands the original barely uses aren't worth chasing up: that only brings up hiss.
      const step = original.tone[band] < -45 && off > 0 ? 0.25 : 0.75
      return Math.round(clamp(gain + off * step, -14, original.tone[band] < -45 ? 6 : 12) * 10) / 10
    })
    const punch = heard.punch - original.punch
    if (Math.abs(punch) > 1) {
      next.compRatio = clamp(now.compRatio * (punch > 0 ? 1.35 : 0.8), 1, 12)
      next.compThreshold = clamp(now.compThreshold - Math.sign(punch) * 3, -40, -6)
    }
    if (heard.tail !== undefined && original.tail !== undefined) next.reverbMix = clamp(now.reverbMix + (original.tail - heard.tail) * 0.012, 0.02, 0.6)
    now = next
    heard = voicePrint(await render(now), sampleRate)
  }
  const distance = voiceDistance(heard, original)
  if (distance < best.distance) best = { chain: now, distance, heard }
  const output = clamp(best.chain.output + original.level - best.heard.level, -24, 12)
  return { chain: { ...best.chain, output }, before, after: best.distance, level: output - best.chain.output }
}
