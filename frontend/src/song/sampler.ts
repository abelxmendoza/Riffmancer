import type { DrumVoice } from '../beatmaker/genres/types'

/**
 * The sampler's ears, pure: find where hits start in a recording, trim one hit cleanly, guess
 * which drum it sounds like, and hear whether it has a pitch (so it can be played as an instrument).
 */

export interface Hit {
  start: number
  end: number
}

const FRAME = 512

function frameEnergies(signal: Float32Array): number[] {
  const energies: number[] = []
  for (let start = 0; start + FRAME <= signal.length; start += FRAME) {
    let sum = 0
    for (let i = start; i < start + FRAME; i++) sum += signal[i] * signal[i]
    energies.push(Math.sqrt(sum / FRAME))
  }
  return energies
}

/**
 * Hits in a recording: places where the level jumps well above the frame before it, at least
 * 80 ms apart. Each hit runs until the next one, or until it fades to near silence.
 */
export function findHits(signal: Float32Array, sampleRate: number, maxSeconds = 2): Hit[] {
  const energies = frameEnergies(signal)
  const peak = Math.max(1e-9, ...energies)
  const floor = peak * 0.08
  const gap = Math.ceil((0.08 * sampleRate) / FRAME)
  const starts: number[] = []
  for (let i = 0; i < energies.length; i++) {
    const before = i > 0 ? energies[i - 1] : 0
    const jump = energies[i] > floor && energies[i] > before * 1.8 + peak * 0.02
    if (jump && (!starts.length || i - starts[starts.length - 1] >= gap)) starts.push(i)
  }
  const silence = peak * 0.006
  return starts.map((frame, index) => {
    const next = index + 1 < starts.length ? starts[index + 1] : energies.length
    let end = frame + 1
    while (end < next && energies[end] > silence) end++
    // Back up a little from the jump so the attack isn't cut.
    const start = Math.max(0, frame * FRAME - Math.round(0.004 * sampleRate))
    return { start, end: Math.min(signal.length, start + Math.round(maxSeconds * sampleRate), end * FRAME) }
  }).filter((hit) => hit.end - hit.start > 0.02 * sampleRate)
}

/** Copies one hit out with a short fade in and out, so it doesn't click. */
export function cutHit(signal: Float32Array, sampleRate: number, hit: Hit): Float32Array {
  const out = signal.slice(hit.start, hit.end)
  const fadeIn = Math.min(out.length, Math.round(0.002 * sampleRate))
  const fadeOut = Math.min(out.length, Math.round(0.02 * sampleRate))
  for (let i = 0; i < fadeIn; i++) out[i] *= i / fadeIn
  for (let i = 0; i < fadeOut; i++) out[out.length - 1 - i] *= i / fadeOut
  let peak = 0
  for (const value of out) peak = Math.max(peak, Math.abs(value))
  if (peak > 0) for (let i = 0; i < out.length; i++) out[i] *= 0.9 / peak
  return out
}

/** How much of a hit's energy sits low (under ~250 Hz) and high (over ~5 kHz), and how long it rings. */
export function texture(hit: Float32Array, sampleRate: number) {
  const lowCoef = 1 - Math.exp((-2 * Math.PI * 250) / sampleRate)
  const highCoef = 1 - Math.exp((-2 * Math.PI * 5000) / sampleRate)
  let low = 0
  let smooth = 0
  let lowEnergy = 0
  let highEnergy = 0
  let energy = 0
  for (const value of hit) {
    low += lowCoef * (value - low)
    smooth += highCoef * (value - smooth)
    const high = value - smooth
    lowEnergy += low * low
    highEnergy += high * high
    energy += value * value
  }
  const total = Math.max(1e-12, energy)
  return { low: lowEnergy / total, high: highEnergy / total, seconds: hit.length / sampleRate }
}

/** Which drum a hit sounds like: mostly low is a kick, mostly high a hat or cymbal. */
export function guessVoice(hit: Float32Array, sampleRate: number): DrumVoice {
  const { low, high, seconds } = texture(hit, sampleRate)
  if (low > 0.6) return seconds > 0.35 || low > 0.8 ? 'kick' : 'tomLow'
  if (high > 0.25 && low < 0.06) return seconds > 0.6 ? 'crash' : seconds > 0.2 ? 'openHat' : 'closedHat'
  return 'snare'
}

/**
 * The pitch of a sustained sound as a MIDI note, by autocorrelation over its steadiest part.
 * Undefined when it doesn't have a clear one (most drums).
 */
export function detectPitch(hit: Float32Array, sampleRate: number): { midi: number; clarity: number } | undefined {
  const size = Math.min(4096, hit.length - Math.floor(hit.length / 4))
  if (size < 1024) return undefined
  const start = Math.min(Math.floor(0.05 * sampleRate), hit.length - size)
  const frame = hit.subarray(start, start + size)
  const minLag = Math.floor(sampleRate / 1500)
  const maxLag = Math.min(Math.floor(sampleRate / 40), Math.floor(size / 2))
  let energy = 0
  for (let i = 0; i < size; i++) energy += frame[i] * frame[i]
  if (energy <= 1e-9) return undefined
  const corr = (lag: number) => {
    let sum = 0
    for (let i = 0; i + lag < size; i++) sum += frame[i] * frame[i + lag]
    return sum / energy
  }
  let bestLag = 0
  let best = 0
  const values: number[] = []
  for (let lag = minLag; lag <= maxLag; lag++) values[lag] = corr(lag)
  for (let lag = minLag + 1; lag < maxLag; lag++) {
    const value = values[lag]
    if (value > values[lag - 1] && value >= values[lag + 1] && value > best * 1.1) { best = value; bestLag = lag }
  }
  if (!bestLag || best < 0.6) return undefined
  // The first strong peak is the period; later ones are multiples of it.
  for (let lag = minLag + 1; lag < bestLag; lag++) {
    if (values[lag] > values[lag - 1] && values[lag] >= values[lag + 1] && values[lag] > best * 0.9) { bestLag = lag; break }
  }
  const frequency = sampleRate / bestLag
  return { midi: Math.round(69 + 12 * Math.log2(frequency / 440)), clarity: Math.min(1, best) }
}

export type SamplerPlan =
  | { kind: 'kit'; hits: { voice: DrumVoice; hit: Hit }[] }
  | { kind: 'drum'; voice: DrumVoice; hit: Hit }
  | { kind: 'instrument'; midi: number; hit: Hit }

/**
 * What to do with a recording: several hits become a kit (one per drum, sliced at the onsets),
 * a single pitched sound becomes an instrument, a single unpitched one becomes a drum.
 * `wants` forces a drum ("as the snare") or the instrument.
 */
export function planSampler(signal: Float32Array, sampleRate: number, wants?: DrumVoice | 'instrument'): SamplerPlan | undefined {
  const hits = findHits(signal, sampleRate, wants === 'instrument' ? 4 : 2)
  if (!hits.length) return undefined
  if (wants && wants !== 'instrument') {
    // From a loop, take the hit that already sounds most like the drum asked for.
    const match = hits.find((hit) => guessVoice(cutHit(signal, sampleRate, hit), sampleRate) === wants)
    return { kind: 'drum', voice: wants, hit: match ?? hits[0] }
  }
  const first = cutHit(signal, sampleRate, hits[0])
  const pitch = detectPitch(first, sampleRate)
  if (wants === 'instrument' || (hits.length === 1 && pitch)) return pitch || wants === 'instrument' ? { kind: 'instrument', midi: pitch?.midi ?? 60, hit: hits[0] } : undefined
  if (hits.length === 1) return { kind: 'drum', voice: guessVoice(first, sampleRate), hit: hits[0] }
  // Slicing: the first hit of each kind of drum wins.
  const chosen = new Map<DrumVoice, Hit>()
  for (const hit of hits.slice(0, 32)) {
    const voice = guessVoice(cutHit(signal, sampleRate, hit), sampleRate)
    if (!chosen.has(voice)) chosen.set(voice, hit)
  }
  return { kind: 'kit', hits: [...chosen].map(([voice, hit]) => ({ voice, hit })) }
}
