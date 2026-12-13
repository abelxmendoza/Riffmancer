import { DRIVE_LABELS, type DriveType } from '../audio/drive'
import { envelope, fft, measureEcho, phraseEnds } from '../studio/analysis/vocalMatch'
import type { SongEdit } from './edit'

/**
 * Listens to a song and estimates the effects on its instruments: how distorted the guitars
 * and bass are and what kind of distortion, chorus or width, echo and room. Works on a full mix
 * (bands stand in for instruments) or, better, on Demucs stems. Pure DSP, runs in the browser.
 *
 * Every reading is an estimate with a confidence. Only effect settings are taken from the song,
 * never its notes, so the person's own song keeps its parts and just borrows the sound.
 */

export type Confidence = 'low' | 'medium' | 'high'
export type FxPart = 'bass' | 'chords' | 'lead' | 'drums'

export interface AudioClip {
  sampleRate: number
  /** One or two channels. */
  channels: Float32Array[]
}

export interface Stems {
  bass?: AudioClip
  /** Demucs "other": guitars, keys, synths. */
  other?: AudioClip
  drums?: AudioClip
}

export interface PartFx {
  /** Patch settings for a design_sound edit (drums: kit settings). */
  settings: Record<string, number | string>
  /** Plain-word readings, e.g. "fuzz, heavy", "wide chorus", "dotted 8th echo". */
  readings: string[]
  confidence: Confidence
}

export interface FxMatch {
  parts: Partial<Record<FxPart, PartFx>>
  /** design_sound edits that put these effects on the current song. */
  edits: SongEdit[]
  /** One line per part for Fret's reply. */
  summary: string[]
  usedStems: boolean
}

export interface ToneFeatures {
  /** Median peak-to-RMS of loud 50 ms frames, dB: clipping squashes it. */
  crest: number
  /** How far a note has dropped 250 ms after it starts, dB: distortion sustains, clean notes fade. */
  drop: number
  /** Median per-frame spectral flatness in the instrument's harmonic range: clipping fills the gaps between harmonics. */
  rough: number
  /** Energy above the body against the body: how much bite and harmonics. */
  harmonics: number
  /** Flat noise in the very top against the presence band: bitcrushing leaves broadband hash. */
  fizz: number
  /** Where the top end falls 30 dB under the mids, Hz. */
  top: number
  /** Stereo correlation (1 = mono), undefined for mono clips. */
  correlation?: number
}

const MAX_SECONDS = 45
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
const lerp = (value: number, inMin: number, inMax: number, outMin: number, outMax: number) => outMin + (clamp(value, Math.min(inMin, inMax), Math.max(inMin, inMax)) - inMin) * (outMax - outMin) / (inMax - inMin)
const db = (value: number) => 10 * Math.log10(Math.max(value, 1e-12))

function percentile(values: number[], p: number): number {
  if (!values.length) return Number.NaN
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.round((p / 100) * (sorted.length - 1))))]
}

/** RBJ biquad. */
export function filter(input: Float32Array, sampleRate: number, type: 'highpass' | 'lowpass', frequency: number): Float32Array {
  const w = (2 * Math.PI * Math.min(frequency, sampleRate * 0.45)) / sampleRate
  const alpha = Math.sin(w) / (2 * Math.SQRT1_2)
  const cos = Math.cos(w)
  const b0 = type === 'lowpass' ? (1 - cos) / 2 : (1 + cos) / 2
  const b1 = type === 'lowpass' ? 1 - cos : -(1 + cos)
  const a0 = 1 + alpha, a1 = -2 * cos, a2 = 1 - alpha
  const out = new Float32Array(input.length)
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0
  for (let i = 0; i < input.length; i++) {
    const x = input[i]
    const y = (b0 * x + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2) / a0
    out[i] = y
    x2 = x1; x1 = x; y2 = y1; y1 = y
  }
  return out
}

const band = (signal: Float32Array, sampleRate: number, low: number, high: number) => filter(filter(signal, sampleRate, 'highpass', low), sampleRate, 'lowpass', high)

/** Up to 45 s from the middle, as mid (mono) plus left and right. */
function trim(clip: AudioClip) {
  const length = Math.min(...clip.channels.map((channel) => channel.length))
  const keep = Math.min(length, Math.round(MAX_SECONDS * clip.sampleRate))
  const start = Math.floor((length - keep) / 2)
  const left = clip.channels[0].subarray(start, start + keep)
  const right = (clip.channels[1] ?? clip.channels[0]).subarray(start, start + keep)
  const mid = new Float32Array(keep)
  for (let i = 0; i < keep; i++) mid[i] = (left[i] + right[i]) / 2
  return { mid, left, right, stereo: clip.channels.length > 1, sampleRate: clip.sampleRate }
}

function averageSpectrum(signal: Float32Array, sampleRate: number) {
  const size = 2048
  const bins = new Float64Array(size / 2)
  const re = new Float64Array(size), im = new Float64Array(size)
  const hop = Math.max(size, Math.floor(signal.length / 200))
  let count = 0
  for (let start = 0; start + size <= signal.length; start += hop) {
    let energy = 0
    for (let i = 0; i < size; i++) {
      re[i] = signal[start + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1)))
      im[i] = 0
      energy += re[i] * re[i]
    }
    if (energy < 1e-6) continue
    fft(re, im)
    for (let i = 0; i < size / 2; i++) bins[i] += re[i] * re[i] + im[i] * im[i]
    count++
  }
  if (count) for (let i = 0; i < bins.length; i++) bins[i] /= count
  return { bins, binHz: sampleRate / size }
}

type Spectrum = ReturnType<typeof averageSpectrum>
function power(spectrum: Spectrum, low: number, high: number) {
  let sum = 0
  for (let i = Math.floor(low / spectrum.binHz); i <= Math.min(spectrum.bins.length - 1, Math.ceil(high / spectrum.binHz)); i++) sum += spectrum.bins[i]
  return sum
}
function flatness(spectrum: Spectrum, low: number, high: number) {
  let logSum = 0, sum = 0, n = 0
  for (let i = Math.floor(low / spectrum.binHz); i <= Math.min(spectrum.bins.length - 1, Math.ceil(high / spectrum.binHz)); i++) {
    const value = spectrum.bins[i] + 1e-20
    logSum += Math.log(value); sum += value; n++
  }
  return n ? Math.exp(logSum / n) / (sum / n) : 0
}
function topEnd(spectrum: Spectrum) {
  const reference = db(power(spectrum, 500, 2000) / (1500 / spectrum.binHz))
  for (let f = Math.min(16000, spectrum.binHz * spectrum.bins.length - 250); f >= 1000; f -= 250) {
    if (db(power(spectrum, f - 250, f) / (250 / spectrum.binHz)) > reference - 30) return f
  }
  return 1000
}
function correlation(a: Float32Array, b: Float32Array) {
  let ab = 0, aa = 0, bb = 0
  for (let i = 0; i < a.length; i += 2) { ab += a[i] * b[i]; aa += a[i] * a[i]; bb += b[i] * b[i] }
  return aa && bb ? ab / Math.sqrt(aa * bb) : 1
}

/** Median per-frame spectral flatness between two frequencies, over loud frames. */
function frameFlatness(signal: Float32Array, sampleRate: number, low: number, high: number): number {
  const size = 2048
  const re = new Float64Array(size), im = new Float64Array(size)
  const hop = Math.max(size, Math.floor(signal.length / 150))
  const values: { energy: number; flat: number }[] = []
  const lo = Math.floor(low / (sampleRate / size)), hi = Math.min(size / 2 - 1, Math.ceil(high / (sampleRate / size)))
  for (let start = 0; start + size <= signal.length; start += hop) {
    let energy = 0
    for (let i = 0; i < size; i++) { re[i] = signal[start + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1))); im[i] = 0; energy += re[i] * re[i] }
    if (energy < 1e-6) continue
    fft(re, im)
    let logSum = 0, sum = 0
    for (let k = lo; k <= hi; k++) { const p = re[k] * re[k] + im[k] * im[k] + 1e-20; logSum += Math.log(p); sum += p }
    const n = hi - lo + 1
    values.push({ energy, flat: Math.exp(logSum / n) / (sum / n) })
  }
  const loud = percentile(values.map((value) => value.energy), 50)
  return percentile(values.filter((value) => value.energy >= loud).map((value) => value.flat), 50) || 0
}

/** Median drop 250 ms after each clear note start, dB (positive = quieter). */
function noteDrop(signal: Float32Array, sampleRate: number): number {
  const env = envelope(signal, sampleRate)
  const loud = percentile(env, 90)
  const drops: number[] = []
  for (let i = 3; i < env.length - 26; i++) {
    if (env[i] < loud - 20 || env[i] - env[i - 3] < 6) continue
    let peak = i
    while (peak + 1 < env.length && env[peak + 1] > env[peak]) peak++
    if (peak + 25 >= env.length) break
    // A new note inside the window would hide the fade; skip those.
    let renewed = false
    for (let t = peak + 2; t <= peak + 25; t++) if (env[t] - env[t - 2] > 4) { renewed = true; break }
    if (!renewed) drops.push(env[peak] - env[peak + 25])
    i = peak + 5
  }
  return drops.length >= 3 ? percentile(drops, 50) : Number.NaN
}

/** Measures the tone of one instrument (a stem, or a band of the mix). */
export function toneFeatures(signal: Float32Array, sampleRate: number, low: number, high: number, stereo?: { left: Float32Array; right: Float32Array }): ToneFeatures {
  const focus = band(signal, sampleRate, low, high)
  const frame = Math.round(sampleRate * 0.05)
  const crests: number[] = []
  const levels: number[] = []
  for (let start = 0; start + frame <= focus.length; start += frame) {
    let sum = 0
    for (let i = start; i < start + frame; i++) sum += focus[i] * focus[i]
    levels.push(sum / frame)
  }
  const loud = percentile(levels, 60)
  levels.forEach((level, index) => {
    if (level < loud || level < 1e-7) return
    let peak = 0
    for (let i = index * frame; i < (index + 1) * frame; i++) peak = Math.max(peak, Math.abs(focus[i]))
    crests.push(20 * Math.log10(peak / Math.sqrt(level)))
  })
  const full = averageSpectrum(filter(signal, sampleRate, 'highpass', low), sampleRate)
  const split = low * 6
  const nyquist = sampleRate / 2
  return {
    crest: percentile(crests, 50),
    drop: noteDrop(focus, sampleRate),
    rough: frameFlatness(focus, sampleRate, low * 2, high),
    harmonics: power(full, split, high * 2) / (power(full, low, split) + 1e-12),
    // Only counts when there is real energy up there (a cab or a lowpass leaves none).
    fizz: nyquist > 15000 && db(power(full, 10000, 15000) / power(full, 1000, 4000)) > -35 ? flatness(full, 10000, 15000) : 0,
    top: topEnd(full),
    correlation: stereo ? correlation(band(stereo.left, sampleRate, 300, 5000), band(stereo.right, sampleRate, 300, 5000)) : undefined,
  }
}

export interface DriveGuess { type?: DriveType; amount: number; label: string }

/** Distortion amount and type from the tone. Clean sounds come back with no type. */
export function guessDrive(tone: ToneFeatures, part: 'bass' | 'guitar'): DriveGuess {
  // Clipping holds notes up: a clean pluck falls 10 dB+ in 250 ms, a driven one only a few.
  const fromDrop = Number.isFinite(tone.drop) ? lerp(tone.drop, 11, 1.5, 0, 1) : undefined
  const fromHarmonics = part === 'bass' ? lerp(tone.harmonics, 0.015, 0.08, 0, 1) : lerp(tone.harmonics, 0.015, 0.1, 0, 1)
  const amount = fromDrop === undefined ? fromHarmonics * 0.7 : clamp(fromDrop * 0.75 + fromHarmonics * 0.25, 0, 1)
  // Flat hash right at the top only comes from digital crushing (a cab or amp rolls it off).
  if (tone.fizz > 0.85) return { type: 'bitcrush', amount: 0.55, label: 'bitcrushed, digital grit' }
  if (amount < 0.2) return { amount: 0, label: 'clean' }
  // From a recording the pedal can't be told apart for sure, so the types follow how hard it
  // clips: tape is gentle, overdrive crunchy, distortion heavy, fuzz all the way (near-endless sustain).
  if (amount >= 0.88) return { type: 'fuzz', amount, label: 'fuzz, or very high gain' }
  if (amount >= 0.68) return { type: 'distortion', amount, label: amount > 0.8 ? 'heavy distortion' : 'distortion' }
  if (amount < 0.45 && tone.harmonics < (part === 'bass' ? 0.035 : 0.04)) return { type: 'tape', amount, label: 'warm, gently saturated' }
  return { type: 'overdrive', amount, label: amount > 0.5 ? 'crunchy overdrive' : 'light overdrive' }
}

/** Echo and room on one instrument, from gaps after its notes. */
function space(signal: Float32Array, sampleRate: number, bpm?: number) {
  const env = envelope(signal, sampleRate)
  const loud = percentile(env, 95)
  const floor = Math.max(percentile(env, 10), loud - 60)
  const ends = phraseEnds(env, floor)
  const echo = measureEcho(env, ends)
  const tails: number[] = []
  for (const end of ends) {
    const from = end.peakIndex + 15, to = Math.min(env.length, end.peakIndex + 40)
    if (to - from < 10) continue
    tails.push(env.slice(from, to).reduce((sum, value) => sum + value, 0) / (to - from) - end.peak)
  }
  const tail = percentile(tails, 50)
  const delay = echo.found ? lerp(echo.level, -24, -6, 0.15, 0.5) : 0
  let echoName = ''
  if (echo.found) {
    const beat = 60 / (bpm ?? 120)
    const names: [string, number][] = [['slapback', 0.1], ['16th', 0.25 * beat], ['8th', 0.5 * beat], ['dotted 8th', 0.75 * beat], ['quarter', beat]]
    echoName = `${names.reduce((best, option) => (Math.abs(option[1] - echo.lag) < Math.abs(best[1] - echo.lag) ? option : best))[0]} note echo`.replace('slapback note', 'slapback')
  }
  return {
    delay,
    echoName,
    reverb: Number.isFinite(tail) ? lerp(tail, -40, -12, 0.05, 0.6) : undefined,
    samples: Math.max(ends.length, 0),
  }
}

const confidenceOf = (samples: number, stems: boolean): Confidence => (stems ? (samples >= 8 ? 'high' : 'medium') : samples >= 12 ? 'medium' : 'low')

function roomWord(reverb: number) {
  return reverb < 0.12 ? 'dry' : reverb < 0.3 ? 'some room' : reverb < 0.45 ? 'lots of reverb' : 'huge reverb'
}

/**
 * Estimates the effects on the instruments of a song. With stems each instrument is heard on
 * its own; on a full mix the bass is the lows and the guitars and keys are the mids.
 */
export function analyzeInstrumentFx(mix: AudioClip, stems: Stems = {}, bpm?: number): FxMatch {
  const usedStems = Boolean(stems.bass || stems.other)
  const song = trim(mix)
  if (song.mid.length < song.sampleRate * 4) throw new Error('That clip is too short. Give me at least 5 seconds of the song.')
  const parts: Partial<Record<FxPart, PartFx>> = {}

  // Bass.
  const bassClip = stems.bass ? trim(stems.bass) : undefined
  const bassSignal = bassClip?.mid ?? filter(song.mid, song.sampleRate, 'lowpass', 1200)
  const bassRate = bassClip?.sampleRate ?? song.sampleRate
  const bassTone = toneFeatures(bassSignal, bassRate, 40, bassClip ? 3000 : 1200)
  const bassDrive = guessDrive(bassTone, 'bass')
  const bassSpace = space(filter(bassSignal, bassRate, 'lowpass', 400), bassRate, bpm)
  {
    const settings: Record<string, number | string> = { drive: Math.round(bassDrive.amount * 100) / 100, cutoff: Math.round(clamp(bassTone.top * 0.6, 600, 6000)) }
    if (bassDrive.type) { settings.driveType = bassDrive.type; settings.driveMix = bassDrive.type === 'fuzz' ? 0.75 : 0.6; settings.driveTone = Math.round(lerp(bassTone.top, 1500, 6000, 0.35, 0.8) * 100) / 100 }
    // A bass with much chorus reads wide on stereo stems.
    const chorus = bassClip?.stereo ? clamp((0.95 - correlation(bassClip.left, bassClip.right)) * 2, 0, 0.6) : 0
    settings.chorus = Math.round(chorus * 100) / 100
    if (bassSpace.reverb !== undefined) settings.reverb = Math.round(Math.min(bassSpace.reverb, 0.3) * 100) / 100
    const readings = [bassDrive.label, chorus > 0.2 ? 'chorused' : '', bassClip ? '' : 'heard through the mix'].filter(Boolean)
    parts.bass = { settings, readings, confidence: bassClip ? 'medium' : bassDrive.amount > 0.6 ? 'medium' : 'low' }
  }

  // Guitars and keys.
  const otherClip = stems.other ? trim(stems.other) : undefined
  const other = otherClip ?? song
  const midSignal = otherClip ? otherClip.mid : band(song.mid, song.sampleRate, 250, 6000)
  const guitarTone = toneFeatures(midSignal, other.sampleRate, 250, 4500, other.stereo ? { left: other.left, right: other.right } : undefined)
  const guitarDrive = guessDrive(guitarTone, 'guitar')
  const guitarSpace = space(band(midSignal, other.sampleRate, 400, 5000), other.sampleRate, bpm)
  const corr = guitarTone.correlation
  const chorus = corr === undefined ? 0 : clamp((0.9 - corr) * 0.9, 0, 0.6)
  const shared = {
    drive: Math.round(guitarDrive.amount * 100) / 100,
    chorus: Math.round(chorus * 100) / 100,
    delay: Math.round(guitarSpace.delay * 100) / 100,
    reverb: Math.round((guitarSpace.reverb ?? 0.15) * 100) / 100,
    cutoff: Math.round(clamp(guitarTone.top * 0.9, 1500, 14000)),
  }
  const guitarSettings: Record<string, number | string> = { ...shared }
  if (guitarDrive.type) { guitarSettings.driveType = guitarDrive.type; guitarSettings.driveMix = 1; guitarSettings.driveTone = Math.round(lerp(guitarTone.top, 3000, 12000, 0.4, 0.85) * 100) / 100 }
  const guitarReadings = [
    guitarDrive.label,
    corr === undefined ? '' : chorus > 0.3 ? 'wide chorus or doubled' : chorus > 0.12 ? 'a little chorus' : 'narrow',
    guitarSpace.echoName,
    guitarSpace.reverb !== undefined ? roomWord(guitarSpace.reverb) : '',
  ].filter(Boolean)
  const guitarConfidence = confidenceOf(guitarSpace.samples, Boolean(otherClip))
  parts.chords = { settings: guitarSettings, readings: guitarReadings, confidence: guitarConfidence }
  // The melody gets the same colour, with a little more echo so it sits on top.
  parts.lead = { settings: { ...guitarSettings, delay: Math.round(clamp(shared.delay + 0.08, 0, 0.6) * 100) / 100 }, readings: guitarReadings, confidence: guitarConfidence }

  // Drums: only the room, and only from a drum stem (in a mix every instrument rings on).
  if (stems.drums) {
    const drums = trim(stems.drums)
    const drumSpace = space(drums.mid, drums.sampleRate, bpm)
    if (drumSpace.reverb !== undefined) {
      const drumTone = toneFeatures(drums.mid, drums.sampleRate, 60, 8000)
      const drumDrive = lerp(drumTone.crest, 16, 8, 0, 0.6)
      parts.drums = { settings: { room: Math.round(drumSpace.reverb * 100) / 100, drive: Math.round(drumDrive * 100) / 100 }, readings: [roomWord(drumSpace.reverb), drumDrive > 0.3 ? 'crushed' : ''].filter(Boolean), confidence: 'medium' }
    }
  }

  const edits: SongEdit[] = (Object.entries(parts) as [FxPart, PartFx][]).map(([part, fx]) => ({ type: 'design_sound', part, settings: fx.settings }))
  const name: Record<FxPart, string> = { bass: 'Bass', chords: 'Guitars/keys', lead: 'Melody', drums: 'Drums' }
  const summary = (Object.entries(parts) as [FxPart, PartFx][])
    .filter(([part]) => part !== 'lead')
    .map(([part, fx]) => `${name[part]}: ${fx.readings.join(', ')}${fx.confidence === 'low' ? ' (rough guess)' : ''}`)
  return { parts, edits, summary, usedStems }
}

export const driveName = (type?: DriveType) => (type ? DRIVE_LABELS[type] : 'clean')
