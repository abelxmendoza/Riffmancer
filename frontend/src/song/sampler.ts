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
export function findHits(signal: Float32Array, sampleRate: number, maxSeconds = 2, floorShare = 0.08): Hit[] {
  const energies = frameEnergies(signal)
  const peak = Math.max(1e-9, ...energies)
  const floor = peak * floorShare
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

/** Beatbox sounds read as drums: a low "b" is a kick, a hissy "ts" a hat, the rest ("k", "pf") a snare. */
function beatboxVoice(hit: Float32Array, sampleRate: number): 'kick' | 'snare' | 'closedHat' | 'openHat' {
  const voice = guessVoice(hit, sampleRate)
  if (voice === 'kick' || voice === 'tomLow') return 'kick'
  // A mouth "ts" has almost no low end and some hiss; a "k" or "pf" snare has body.
  const { low, high, seconds } = texture(hit, sampleRate)
  if (low < 0.06 && high > 0.08) return seconds > 0.2 ? 'openHat' : 'closedHat'
  return 'snare'
}

export interface BeatboxBeat {
  /** Tempo the hits fit best, BPM. */
  bpm: number
  /** One bar of 16 steps per drum ("x..." lines), folded from every bar played. */
  pattern: Partial<Record<DrumVoice, string>>
  /** How many bars were heard. */
  bars: number
  /** One hit per drum for the kit. */
  kit: { voice: DrumVoice; hit: Hit }[]
}

/**
 * A beatboxed groove: every hit classified as kick, snare or hat, a tempo that puts the hits on a
 * 16th-note grid (the first hit is the downbeat), and the bars folded into one 16-step pattern
 * (a step plays when it was hit in at least half the bars). `bpm` fixes the tempo instead.
 */
export function beatboxToDrums(signal: Float32Array, sampleRate: number, bpm?: number): BeatboxBeat | undefined {
  // Beatboxed hats are much quieter than the kick, so listen lower than the sampler does.
  const hits = findHits(signal, sampleRate, 0.4, 0.03)
  if (hits.length < 3) return undefined
  const voices = hits.map((hit) => beatboxVoice(cutHit(signal, sampleRate, hit), sampleRate))
  const times = hits.map((hit) => (hit.start - hits[0].start) / sampleRate)
  // The tempo where hits sit closest to 16ths, nudged toward common tempos (a lazy fit loves slow ones).
  const fit = (tempo: number) => {
    const step = 60 / tempo / 4
    let error = 0
    for (const time of times) { const off = time / step - Math.round(time / step); error += off * off }
    return error / times.length + Math.abs(tempo - 110) / 4000
  }
  let best = bpm ?? 0
  if (!bpm) {
    let bestError = Infinity
    for (let tempo = 70; tempo <= 180; tempo += 0.5) { const error = fit(tempo); if (error < bestError) { bestError = error; best = tempo } }
  }
  const step = 60 / best / 4
  const steps = times.map((time) => Math.round(time / step))
  const bars = Math.max(1, Math.ceil((steps[steps.length - 1] + 1) / 16))
  const votes = new Map<string, number>()
  steps.forEach((at, index) => {
    const key = `${voices[index]}:${at % 16}`
    votes.set(key, (votes.get(key) ?? 0) + 1)
  })
  const need = Math.max(1, Math.floor(bars / 2))
  const pattern: Partial<Record<DrumVoice, string>> = {}
  for (const voice of ['kick', 'snare', 'closedHat', 'openHat'] as const) {
    const line = Array.from({ length: 16 }, (_, at) => ((votes.get(`${voice}:${at}`) ?? 0) >= need ? (at % 4 === 0 ? 'X' : 'x') : '.')).join('')
    if (line.includes('x') || line.includes('X')) pattern[voice] = line
  }
  if (!Object.keys(pattern).length) return undefined
  const kit = new Map<DrumVoice, Hit>()
  hits.forEach((hit, index) => { if (!kit.has(voices[index])) kit.set(voices[index], hit) })
  return { bpm: Math.round(best), pattern, bars, kit: [...kit].map(([voice, hit]) => ({ voice, hit })) }
}
