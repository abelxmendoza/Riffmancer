import type { ScaleName } from '../beatmaker/theory'
import { fft } from '../studio/analysis/vocalMatch'

/**
 * Listens to a song (an upload or a recording off the radio) and measures what makes it feel
 * the way it does: tempo, key, loudness, brightness, low end, grit and how busy it is. Pure DSP
 * on raw samples, so it runs in the browser and in tests. Everything here is an estimate: a
 * full mix blurs every number, and the tempo can come out at half or double.
 *
 * Only these broad traits are kept. Nothing of the song's melody, chords or lyrics is copied.
 */

export interface SongInput {
  sampleRate: number
  /** One or two channels. */
  channels: Float32Array[]
}

export type Confidence = 'low' | 'medium' | 'high'

export interface SongFeatures {
  /** Seconds of audio that were listened to. */
  seconds: number
  bpm: number
  bpmConfidence: Confidence
  /** 0 = C … 11 = B. */
  root: number
  scale: Extract<ScaleName, 'major' | 'minor'>
  keyConfidence: Confidence
  /** Average loudness of the loud parts, dBFS. */
  loudness: number
  /** Loud parts minus quiet parts, dB: small means squashed and constant. */
  dynamics: number
  /** Spectral centroid, Hz: higher sounds brighter. */
  brightness: number
  /** Share of energy below 150 Hz, 0–1: how much bass and kick. */
  lowEnd: number
  /** How much steady upper-harmonic fizz the notes carry, 0–1: distortion and fuzz push it up. */
  grit: number
  /** Drum hits and note starts per second. */
  busyness: number
}

const TARGET_RATE = 11025
const MAX_SECONDS = 60

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

function percentile(values: number[], p: number): number {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.round((p / 100) * (sorted.length - 1))))]
}

/** Mono, at most a minute from the middle of the song, at about 11 kHz. */
export function prepare(input: SongInput): { signal: Float32Array; sampleRate: number } {
  const length = Math.min(...input.channels.map((channel) => channel.length))
  const keep = Math.min(length, Math.floor(MAX_SECONDS * input.sampleRate))
  // Skip a quiet intro on long songs by starting a little in.
  const start = length > keep ? Math.floor(Math.min((length - keep) / 2, 20 * input.sampleRate)) : 0
  const factor = Math.max(1, Math.round(input.sampleRate / TARGET_RATE))
  const out = new Float32Array(Math.floor(keep / factor))
  const count = input.channels.length
  for (let i = 0; i < out.length; i++) {
    // Averaging the block is a crude lowpass, plenty for these measurements.
    let sum = 0
    const from = start + i * factor
    for (let k = 0; k < factor; k++) for (let c = 0; c < count; c++) sum += input.channels[c][from + k]
    out[i] = sum / (factor * count)
  }
  return { signal: out, sampleRate: input.sampleRate / factor }
}

interface Frames {
  /** Magnitude spectra, one per hop. */
  spectra: Float64Array[]
  size: number
  hop: number
}

function stft(signal: Float32Array, size: number, hop: number): Frames {
  const window = new Float64Array(size).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1)))
  const spectra: Float64Array[] = []
  const re = new Float64Array(size)
  const im = new Float64Array(size)
  for (let start = 0; start + size <= signal.length; start += hop) {
    for (let i = 0; i < size; i++) { re[i] = signal[start + i] * window[i]; im[i] = 0 }
    fft(re, im)
    const magnitude = new Float64Array(size / 2)
    for (let k = 0; k < size / 2; k++) magnitude[k] = Math.hypot(re[k], im[k])
    spectra.push(magnitude)
  }
  return { spectra, size, hop }
}

/** How much new sound starts in each frame (log spectral flux). */
export function onsetEnvelope(frames: Frames): number[] {
  const flux: number[] = [0]
  for (let f = 1; f < frames.spectra.length; f++) {
    let sum = 0
    const now = frames.spectra[f]
    const before = frames.spectra[f - 1]
    for (let k = 1; k < now.length; k++) {
      const rise = Math.log1p(100 * now[k]) - Math.log1p(100 * before[k])
      if (rise > 0) sum += rise
    }
    flux.push(sum)
  }
  // Remove the slow trend so only hits stand out.
  const smooth = 16
  return flux.map((value, index) => {
    let local = 0
    let n = 0
    for (let j = Math.max(0, index - smooth); j <= Math.min(flux.length - 1, index + smooth); j++) { local += flux[j]; n++ }
    return Math.max(0, value - local / n)
  })
}

/**
 * Tempo from the onset envelope's autocorrelation, with a gentle preference for the tempos
 * people tap along to (around 120). Returns BPM and how much the best lag stands out.
 */
export function estimateTempo(onsets: number[], frameRate: number): { bpm: number; strength: number } {
  const mean = onsets.reduce((sum, value) => sum + value, 0) / Math.max(1, onsets.length)
  const centred = onsets.map((value) => value - mean)
  const minLag = Math.floor((60 / 200) * frameRate)
  const maxLag = Math.ceil((60 / 60) * frameRate)
  const scores: number[] = []
  for (let lag = 0; lag <= maxLag; lag++) {
    if (lag < minLag) { scores.push(0); continue }
    let sum = 0
    for (let i = lag; i < centred.length; i++) sum += centred[i] * centred[i - lag]
    scores.push(sum / (centred.length - lag))
  }
  // Each candidate also gets credit for its double lag (the beat repeats every bar too).
  const weighted = scores.map((score, lag) => {
    if (lag < minLag) return -Infinity
    const bpm = (60 * frameRate) / lag
    const prior = Math.exp(-0.5 * (Math.log2(bpm / 120) / 0.9) ** 2)
    const double = scores[lag * 2] ?? 0
    return (score + 0.5 * Math.max(0, double)) * prior
  })
  let best = minLag
  for (let lag = minLag; lag <= maxLag; lag++) if (weighted[lag] > weighted[best]) best = lag
  // Parabolic fit between neighbouring lags for a sub-frame tempo.
  const a = scores[best - 1] ?? scores[best]
  const b = scores[best]
  const c = scores[best + 1] ?? scores[best]
  const shift = a - 2 * b + c === 0 ? 0 : clamp((0.5 * (a - c)) / (a - 2 * b + c), -0.5, 0.5)
  const positive = scores.slice(minLag).filter((score) => score > 0)
  const typical = positive.length ? positive.reduce((sum, value) => sum + value, 0) / positive.length : 1
  return { bpm: (60 * frameRate) / (best + shift), strength: typical > 0 ? b / typical : 0 }
}

// Krumhansl–Kessler key profiles.
const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]

function correlate(a: number[], b: number[]): number {
  const ma = a.reduce((s, v) => s + v, 0) / a.length
  const mb = b.reduce((s, v) => s + v, 0) / b.length
  let num = 0, da = 0, dbb = 0
  for (let i = 0; i < a.length; i++) { num += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; dbb += (b[i] - mb) ** 2 }
  return da && dbb ? num / Math.sqrt(da * dbb) : 0
}

/** Key from a pitch-class profile of the whole excerpt. */
export function estimateKey(frames: Frames, sampleRate: number): { root: number; scale: 'major' | 'minor'; strength: number } {
  const chroma = new Array(12).fill(0)
  /** What the bass plays: the home note usually sits there most. */
  const bass = new Array(12).fill(0)
  const binHz = sampleRate / frames.size
  const lo = Math.ceil(65 / binHz)
  const hi = Math.min(frames.size / 2 - 1, Math.floor(2100 / binHz))
  for (const spectrum of frames.spectra) {
    // Each frame's own profile, peaks only, normalized so loud drum hits don't outvote the notes.
    const frame = new Array(12).fill(0)
    for (let k = lo; k <= hi; k++) {
      if (spectrum[k] < spectrum[k - 1] || spectrum[k] < spectrum[k + 1]) continue
      const midi = 69 + 12 * Math.log2((k * binHz) / 440)
      const pitch = Math.round(midi)
      // Bins between two notes say little about either.
      if (Math.abs(midi - pitch) > 0.3) continue
      frame[((pitch % 12) + 12) % 12] += spectrum[k] ** 2
    }
    const top = Math.max(...frame)
    if (top > 0) for (let i = 0; i < 12; i++) chroma[i] += Math.sqrt(frame[i] / top)
    let lowest = -1, lowestPower = 0
    for (let k = Math.ceil(35 / binHz); k <= Math.floor(220 / binHz); k++) {
      if (spectrum[k] ** 2 > lowestPower) { lowestPower = spectrum[k] ** 2; lowest = k }
    }
    if (lowest > 0) bass[((Math.round(69 + 12 * Math.log2((lowest * binHz) / 440)) % 12) + 12) % 12] += 1
  }
  let best = { root: 0, scale: 'minor' as 'major' | 'minor', score: -Infinity }
  const scores: number[] = []
  for (let root = 0; root < 12; root++) {
    const rotated = chroma.map((_, i) => chroma[(i + root) % 12])
    for (const [scale, profile] of [['major', MAJOR], ['minor', MINOR]] as const) {
      const score = correlate(rotated, profile)
      scores.push(score)
      if (score > best.score) best = { root, scale, score }
    }
  }
  const sorted = [...scores].sort((x, y) => y - x)
  const strength = best.score - sorted[1] + best.score / 4
  // A minor and C major share every note; let the bass decide between relatives.
  const relative = best.scale === 'major' ? { root: (best.root + 9) % 12, scale: 'minor' as const } : { root: (best.root + 3) % 12, scale: 'major' as const }
  const relativeScore = scores[relative.root * 2 + (relative.scale === 'major' ? 0 : 1)]
  if (relativeScore > best.score - 0.12 && bass[relative.root] > bass[best.root] * 1.2) return { ...relative, strength: Math.max(0, strength - 0.1) }
  return { root: best.root, scale: best.scale, strength }
}

function confidence(value: number, medium: number, high: number): Confidence {
  return value >= high ? 'high' : value >= medium ? 'medium' : 'low'
}

/** Everything Fret measures about a song. */
export function analyzeSong(input: SongInput): SongFeatures {
  const { signal, sampleRate } = prepare(input)
  if (signal.length < sampleRate * 4) throw new Error('That clip is too short. Give me at least 5 seconds of the song.')

  // Fine frames for rhythm and tone, long frames for pitch.
  const rhythm = stft(signal, 1024, 256)
  const pitch = stft(signal, 4096, 2048)
  const frameRate = sampleRate / rhythm.hop

  const binHz = sampleRate / rhythm.size
  const lowBin = Math.round(150 / binHz)
  const midLo = Math.round(120 / binHz)
  const midMid = Math.round(900 / binHz)
  const midHi = Math.round(4500 / binHz)
  const levels: number[] = []
  let centroidSum = 0, centroidWeight = 0, lowEnergy = 0, totalEnergy = 0
  const harmonics: number[] = []
  for (const spectrum of rhythm.spectra) {
    let energy = 0, weighted = 0, low = 0
    for (let k = 1; k < spectrum.length; k++) {
      const power = spectrum[k] ** 2
      energy += power
      weighted += power * k * binHz
      if (k <= lowBin) low += power
    }
    const level = 10 * Math.log10(Math.max(1e-12, (2 * energy) / (rhythm.size * rhythm.size / 4)))
    levels.push(level)
    if (energy > 0) { centroidSum += weighted; centroidWeight += energy; lowEnergy += low; totalEnergy += energy }
    // Upper harmonics against the body of the notes. Distortion keeps this high all the time;
    // a hi-hat only spikes it for an instant, so a low percentile ignores the drums.
    let body = 0, upper = 0
    for (let k = midLo; k < midMid; k++) body += spectrum[k] ** 2
    for (let k = midMid; k <= midHi; k++) upper += spectrum[k] ** 2
    if (body + upper > 1e-6) harmonics.push(upper / (body + 1e-9))
  }

  const loud = percentile(levels, 90)
  const quiet = percentile(levels.filter((level) => level > -70), 15)
  const onsets = onsetEnvelope(rhythm)
  const tempo = estimateTempo(onsets, frameRate)
  const key = estimateKey(pitch, sampleRate)

  // Count onset peaks that clearly stand out.
  const threshold = percentile(onsets, 75) + 0.5 * percentile(onsets, 50)
  let hits = 0
  for (let i = 1; i < onsets.length - 1; i++) if (onsets[i] > threshold && onsets[i] >= onsets[i - 1] && onsets[i] > onsets[i + 1]) hits++

  return {
    seconds: Math.round((signal.length / sampleRate) * 10) / 10,
    bpm: Math.round(tempo.bpm * 10) / 10,
    bpmConfidence: confidence(tempo.strength, 1.8, 3),
    root: key.root,
    scale: key.scale,
    keyConfidence: confidence(key.strength, 0.25, 0.4),
    loudness: Math.round(loud * 10) / 10,
    dynamics: Math.round((loud - quiet) * 10) / 10,
    brightness: Math.round(centroidWeight ? centroidSum / centroidWeight : 0),
    lowEnd: Math.round((totalEnergy ? lowEnergy / totalEnergy : 0) * 100) / 100,
    grit: Math.round(clamp(percentile(harmonics, 30) / 0.35, 0, 1) * 100) / 100,
    busyness: Math.round((hits / (signal.length / sampleRate)) * 10) / 10,
  }
}
