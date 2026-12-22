import type { BassRig } from './bassRig'
import { filter, type PartFx } from './fxMatch'
import { findHits, type Hit } from './sampler'

/**
 * "Make my drums sound like this": the kick's pitch and length, the snare's snap and length, the
 * hats' length and the room, heard from a recording (a drum loop, or a full song through the mix).
 * Pure; returns kit settings for a design_sound edit, so the song's own drum notes stay.
 */

export interface DrumTone {
  settings: Record<string, number>
  readings: string[]
  confidence: 'low' | 'medium'
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
const median = (values: number[]) => { if (!values.length) return Number.NaN; const sorted = [...values].sort((a, b) => a - b); return sorted[Math.floor(sorted.length / 2)] }

/** Seconds until a hit's envelope falls 20 dB under its peak (50 ms frames are too coarse; 5 ms). */
function ringTime(signal: Float32Array, sampleRate: number, hit: Hit): number {
  const frame = Math.max(1, Math.round(0.005 * sampleRate))
  let peak = 0
  const levels: number[] = []
  for (let start = hit.start; start + frame <= Math.min(signal.length, hit.start + sampleRate); start += frame) {
    let sum = 0
    for (let i = start; i < start + frame; i++) sum += signal[i] * signal[i]
    const level = Math.sqrt(sum / frame)
    levels.push(level)
    peak = Math.max(peak, level)
  }
  const floor = peak * 0.1
  const top = levels.indexOf(peak)
  for (let i = top; i < levels.length; i++) if (levels[i] < floor) return (i * frame) / sampleRate
  return (levels.length * frame) / sampleRate
}

/** The main frequency of a low hit, from zero crossings in its body (30–150 ms in). */
function lowPitch(signal: Float32Array, sampleRate: number, hit: Hit): number {
  const from = hit.start + Math.round(0.03 * sampleRate)
  const to = Math.min(signal.length, hit.start + Math.round(0.15 * sampleRate))
  let crossings = 0
  for (let i = from + 1; i < to; i++) if ((signal[i - 1] < 0) !== (signal[i] < 0)) crossings++
  return (crossings / 2) / Math.max(1e-6, (to - from) / sampleRate)
}

/** Energy 150–400 ms after hits against the hit itself: how much room rings on. */
function roomShare(signal: Float32Array, sampleRate: number, hits: Hit[]): number {
  const shares: number[] = []
  for (const hit of hits.slice(0, 24)) {
    const energy = (from: number, to: number) => { let sum = 0; for (let i = Math.max(0, from); i < Math.min(signal.length, to); i++) sum += signal[i] * signal[i]; return sum / Math.max(1, to - from) }
    const body = energy(hit.start, hit.start + Math.round(0.05 * sampleRate))
    const tail = energy(hit.start + Math.round(0.15 * sampleRate), hit.start + Math.round(0.4 * sampleRate))
    if (body > 0) shares.push(tail / body)
  }
  return median(shares)
}

export function matchDrumTone(mono: Float32Array, sampleRate: number, drumsOnly = false): DrumTone | undefined {
  const kickBand = filter(mono, sampleRate, 'lowpass', 140)
  const snareBand = filter(filter(mono, sampleRate, 'highpass', 900), sampleRate, 'lowpass', 6000)
  const hatBand = filter(mono, sampleRate, 'highpass', 7000 > sampleRate / 2.2 ? sampleRate / 3 : 7000)
  const kicks = findHits(kickBand, sampleRate, 1, 0.2)
  const snares = findHits(snareBand, sampleRate, 0.6, 0.25)
  const hats = findHits(hatBand, sampleRate, 0.5, 0.15)
  if (kicks.length < 2 && snares.length < 2) return undefined

  const settings: Record<string, number> = {}
  const readings: string[] = []
  if (kicks.length >= 2) {
    const pitch = median(kicks.map((hit) => lowPitch(kickBand, sampleRate, hit)))
    const ring = median(kicks.map((hit) => ringTime(kickBand, sampleRate, hit)))
    if (Number.isFinite(pitch)) settings.kickPitch = Math.round(clamp(pitch, 25, 75))
    if (Number.isFinite(ring)) settings.kickDecay = Math.round(clamp(ring * 1.2, 0.1, 1.6) * 100) / 100
    readings.push(`${ring > 0.5 ? 'long, boomy' : ring < 0.2 ? 'short, tight' : 'medium'} kick around ${settings.kickPitch ?? '?'} Hz`)
  }
  if (snares.length >= 2) {
    const ring = median(snares.map((hit) => ringTime(snareBand, sampleRate, hit)))
    // Snap: how much of the snare band sits in its top half.
    const top = filter(snareBand, sampleRate, 'highpass', 3000)
    let all = 0
    let high = 0
    for (const hit of snares.slice(0, 24)) for (let i = hit.start; i < Math.min(mono.length, hit.start + Math.round(0.08 * sampleRate)); i++) { all += snareBand[i] * snareBand[i]; high += top[i] * top[i] }
    const snap = all > 0 ? high / all : 0.3
    settings.snareDecay = Math.round(clamp(ring, 0.06, 0.5) * 100) / 100
    settings.snareBrightness = Math.round(clamp(1500 + snap * 9000, 1500, 9000))
    settings.snareTone = Math.round(clamp(0.8 - snap, 0.2, 0.8) * 100) / 100
    readings.push(`${snap > 0.45 ? 'bright, cracking' : snap < 0.2 ? 'dark, fat' : 'round'} snare, ${ring > 0.25 ? 'long' : 'short'}`)
  }
  if (hats.length >= 3) {
    const ring = median(hats.map((hit) => ringTime(hatBand, sampleRate, hit)))
    settings.hatDecay = Math.round(clamp(ring * 0.8, 0.02, 0.3) * 100) / 100
    readings.push(`${ring > 0.12 ? 'open, washy' : 'tight'} hats`)
  }
  // The room is only trustworthy when it's just drums: in a mix everything else rings on too.
  if (drumsOnly) {
    const room = roomShare(snareBand, sampleRate, snares.length ? snares : kicks)
    if (Number.isFinite(room)) { settings.room = Math.round(clamp(room * 3, 0.03, 0.6) * 100) / 100; readings.push(settings.room > 0.3 ? 'big room' : settings.room < 0.1 ? 'dry' : 'some room') }
  }
  return { settings, readings, confidence: drumsOnly && kicks.length >= 4 ? 'medium' : 'low' }
}

/** The bass rig closest to the bass heard in a recording (from fxMatch's estimate). */
export function closestBassRig(bass: PartFx | undefined, genreId?: string): BassRig | undefined {
  if (!bass) return undefined
  const drive = Number(bass.settings.drive ?? 0)
  const type = bass.settings.driveType
  const chorus = Number(bass.settings.chorus ?? 0)
  const cutoff = Number(bass.settings.cutoff ?? 1800)
  const amp: BassRig['amp'] = chorus > 0.2 ? 'sub' : type === 'fuzz' ? 'fuzz' : drive > 0.45 ? 'grind' : drive > 0.15 ? 'tube' : 'di'
  const heavy = genreId ? /metal|djent|drum-and-bass/.test(genreId) : false
  const model: BassRig['model'] = heavy || cutoff >= 3200 ? 'active-five' : cutoff >= 2200 ? 'j-style' : 'p-style'
  return { model, amp }
}
