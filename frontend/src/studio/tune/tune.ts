import { NOTE_NAMES, SCALES, type ScaleName } from '../../beatmaker/theory'
import { detectKey } from '../../riff/notes'
import { hzToMidi, trackPitch, type PitchTrack } from './pitch'
import { psola } from './psola'

/**
 * Pitch correction: track the sung pitch, pick the nearest note of the song's key, and pull the
 * voice toward it. How hard and how fast it pulls is the whole sound:
 * - subtle: half-way, slowly, so vibrato and slides survive (a touch-up nobody hears)
 * - natural: most of the way within ~60 ms (the modern pop vocal)
 * - hard: all the way, instantly (the robotic T-Pain / trap effect)
 */

export type TuneAmount = 'subtle' | 'natural' | 'hard'

export interface TuneSettings {
  amount: TuneAmount
  /** The key. Without one, every semitone is allowed (chromatic). */
  root?: number
  scale?: ScaleName
}

export const TUNE_STYLE: Record<TuneAmount, { strength: number; speedMs: number; label: string; about: string }> = {
  subtle: { strength: 0.55, speedMs: 150, label: 'Subtle', about: 'A light touch-up. Keeps vibrato and slides.' },
  natural: { strength: 0.9, speedMs: 60, label: 'Natural', about: 'In tune like a modern record, still human.' },
  hard: { strength: 1, speedMs: 0, label: 'Hard', about: 'Snaps to every note: the robotic autotune effect.' },
}

export const tuneSignature = (settings: TuneSettings) => `${settings.amount}|${settings.root ?? 'chromatic'}|${settings.scale ?? ''}`

export function tuneLabel(settings: TuneSettings): string {
  const key = settings.root !== undefined && settings.scale ? `${NOTE_NAMES[settings.root]} ${settings.scale}` : 'every note'
  return `${TUNE_STYLE[settings.amount].label} tuning to ${key}`
}

/** The nearest allowed MIDI note (fractional input). */
export function nearestNote(midi: number, root?: number, scale?: ScaleName): number {
  const allowed = root !== undefined && scale ? SCALES[scale].map((step) => (root + step) % 12) : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
  let best = Math.round(midi)
  let distance = Infinity
  for (let note = Math.floor(midi) - 2; note <= Math.ceil(midi) + 2; note++) {
    if (!allowed.includes(((note % 12) + 12) % 12)) continue
    const d = Math.abs(note - midi)
    if (d < distance) { distance = d; best = note }
  }
  return best
}

/** Semitones to move each frame (0 when unvoiced), after strength and retune speed. */
export function correctionCurve(track: PitchTrack, rate: number, settings: TuneSettings): number[] {
  const style = TUNE_STYLE[settings.amount]
  const frameSeconds = track.hop / rate
  const follow = style.speedMs <= 0 ? 1 : 1 - Math.exp(-frameSeconds / (style.speedMs / 1000))
  let smoothed = 0
  let wasVoiced = false
  return track.frames.map((frame) => {
    if (frame.hz <= 0) { wasVoiced = false; return 0 }
    const midi = hzToMidi(frame.hz)
    const wanted = (nearestNote(midi, settings.root, settings.scale) - midi) * style.strength
    // A new phrase starts already corrected; inside a phrase the correction glides at the retune speed.
    smoothed = wasVoiced ? smoothed + (wanted - smoothed) * follow : wanted
    wasVoiced = true
    return smoothed
  })
}

/** The key the singer is in, from the notes they hold longest (when the song's key isn't known). */
export function keyOfVoice(track: PitchTrack): { root: number; scale: ScaleName } | undefined {
  const notes = track.frames.filter((frame) => frame.hz > 0).map((frame) => ({ midi: Math.round(hzToMidi(frame.hz)), weight: 1 }))
  if (notes.length < 50) return undefined
  const key = detectKey(notes)
  return key.fit > 0.6 ? { root: key.root, scale: key.scale } : undefined
}

export interface TuneResult {
  channels: Float32Array[]
  /** Average distance from the note before and after, in cents. */
  centsBefore: number
  centsAfter: number
}

/** Tunes a take. Pure: returns new audio, the original is untouched. */
export function tuneAudio(channels: Float32Array[], rate: number, settings: TuneSettings): TuneResult {
  const mono = channels.length === 1 ? channels[0] : Float32Array.from(channels[0], (sample, i) => (sample + (channels[1]?.[i] ?? sample)) / 2)
  const track = trackPitch(mono, rate)
  const curve = correctionCurve(track, rate, settings)
  const first = track.frames[0]?.at ?? 0
  const ratio = (at: number) => {
    const index = (at - first) / track.hop
    const low = Math.max(0, Math.min(curve.length - 1, Math.floor(index)))
    const high = Math.min(curve.length - 1, low + 1)
    const blend = Math.max(0, Math.min(1, index - low))
    return Math.pow(2, (curve[low] * (1 - blend) + curve[high] * blend) / 12)
  }
  const tuned = psola(channels, rate, track, ratio)
  const off = (frames: PitchTrack['frames']) => {
    const voiced = frames.filter((frame) => frame.hz > 0)
    if (!voiced.length) return 0
    return Math.round(voiced.reduce((sum, frame) => { const midi = hzToMidi(frame.hz); return sum + Math.abs(nearestNote(midi, settings.root, settings.scale) - midi) * 100 }, 0) / voiced.length)
  }
  const after = trackPitch(tuned.length === 1 ? tuned[0] : Float32Array.from(tuned[0], (sample, i) => (sample + (tuned[1]?.[i] ?? sample)) / 2), rate)
  return { channels: tuned, centsBefore: off(track.frames), centsAfter: off(after.frames) }
}
