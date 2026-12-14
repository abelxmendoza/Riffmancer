import { hzToMidi, yin } from '../studio/tune/pitch'

/**
 * Hears notes as you play: finds where each note starts (a jump in loudness) and what pitch it
 * is (YIN, a short while after the attack, when the string has settled). Pure: it is fed blocks
 * of samples with their audio-clock frame, so it can be tested with made-up audio.
 */

export type JamInstrument = 'bass' | 'guitar' | 'keys' | 'other'

export interface JamNote {
  /** Audio-clock seconds when the note started. */
  time: number
  /** MIDI note, or undefined for a hit with no clear pitch (a muted strum, a slap, a tap). */
  midi?: number
  /** 0–1 from how hard it was played. */
  velocity: number
}

export const RANGES: Record<JamInstrument, { minHz: number; maxHz: number }> = {
  bass: { minHz: 38, maxHz: 420 },
  guitar: { minHz: 70, maxHz: 1100 },
  keys: { minHz: 50, maxHz: 1400 },
  other: { minHz: 60, maxHz: 1100 },
}

const HOP = 256
const WINDOW_HOPS = 4
/** Samples gathered after an attack before the pitch is read. */
const PITCH_WINDOW = 4096
const MIN_GAP = 0.09
const RISE = 1.9
const FLOOR = 0.012

export class NoteListener {
  private readonly ring: Float32Array
  /** Absolute frame of ring[0]. */
  private ringStart = 0
  private filled = 0
  private hopFill = 0
  private hopEnergy = 0
  private envelope = 0
  /** Loudness of the window before the current one. */
  private previous = 0
  private hops: number[] = []
  /** The loudest note lately, slowly forgotten. */
  private peak = 0
  private lastOnset = -Infinity
  private pending: { frame: number; level: number } | undefined
  private cutShort: JamNote[] = []

  constructor(readonly rate: number, readonly instrument: JamInstrument = 'bass') {
    this.ring = new Float32Array(PITCH_WINDOW * 4)
  }

  /** Feeds a block recorded starting at audio-clock `frame`. Returns notes that are now known. */
  feed(samples: Float32Array, frame: number): JamNote[] {
    const notes: JamNote[] = []
    if (this.filled === 0) this.ringStart = frame
    // Keep the ring contiguous: if the block doesn't follow on, start over.
    if (frame !== this.ringStart + this.filled) {
      this.ringStart = frame
      this.filled = 0
      this.pending = undefined
    }
    for (let index = 0; index < samples.length; index++) {
      if (this.filled === this.ring.length) {
        // Drop the oldest half.
        const half = this.ring.length / 2
        this.ring.copyWithin(0, half)
        this.ringStart += half
        this.filled -= half
      }
      const value = samples[index]
      this.ring[this.filled++] = value
      this.hopEnergy += value * value
      this.hopFill += 1
      if (this.hopFill === HOP) {
        // Loudness over the last 4 hops (about 20 ms), longer than one wave of a low bass note,
        // so the level doesn't wobble with the wave itself.
        this.hops.push(this.hopEnergy)
        if (this.hops.length > WINDOW_HOPS * 2) this.hops.shift()
        const recent = this.hops.slice(-WINDOW_HOPS)
        const level = Math.sqrt(recent.reduce((sum, value) => sum + value, 0) / (recent.length * HOP))
        const before = this.hops.length > WINDOW_HOPS ? this.hops.slice(0, this.hops.length - WINDOW_HOPS).slice(-WINDOW_HOPS) : []
        this.previous = before.length ? Math.sqrt(before.reduce((sum, value) => sum + value, 0) / (before.length * HOP)) : 0
        const at = this.ringStart + this.filled - HOP
        this.onHop(level, at)
        this.hopFill = 0
        this.hopEnergy = 0
      }
      const pending = this.pending
      if (pending && this.ringStart + this.filled >= pending.frame + PITCH_WINDOW + this.settle()) {
        notes.push(this.readNote(pending))
        this.pending = undefined
      }
    }
    if (this.cutShort.length) notes.unshift(...this.cutShort.splice(0))
    return notes.sort((a, b) => a.time - b.time)
  }

  /** How long after the attack to wait before reading pitch (the pick noise passes). */
  private settle() {
    return Math.round(this.rate * 0.012)
  }

  private onHop(level: number, frame: number) {
    const time = frame / this.rate
    // A new note: louder than what's ringing, or a sharp jump from the hop before (a repeated
    // note on a string that is still ringing).
    const jump = level > this.previous * 1.6 && level - this.previous > FLOOR
    const rising = level > FLOOR && (level > this.envelope * RISE || jump)
    if (rising && time - this.lastOnset >= MIN_GAP) {
      this.lastOnset = time
      this.peak = Math.max(level, this.peak * 0.97)
      // A note still waiting for its pitch is cut short: keep it, without a pitch.
      if (this.pending) this.cutShort.push({ time: this.pending.frame / this.rate, velocity: velocityOf(this.pending.level, this.peak) })
      this.pending = { frame, level }
    } else if (this.pending && level > this.pending.level) {
      this.pending.level = level
      this.peak = Math.max(this.peak, level)
    }
    // Fast attack, slow release, so a ringing note doesn't trigger again.
    this.envelope = level > this.envelope ? level : this.envelope * 0.88 + level * 0.12
  }

  private readNote(pending: { frame: number; level: number }): JamNote {
    const start = pending.frame - this.ringStart + this.settle()
    const size = Math.min(PITCH_WINDOW, this.filled - start)
    const hz = start >= 0 && size > 512 ? yin(this.ring, this.rate, start, size, RANGES[this.instrument]) : 0
    const midi = hz > 0 ? Math.round(hzToMidi(hz)) : undefined
    return { time: pending.frame / this.rate, midi, velocity: velocityOf(pending.level, this.peak) }
  }
}

/** How hard, against the loudest you've played lately (an input's level depends on its gain knob). */
function velocityOf(this: void, level: number, peak: number) {
  return Math.max(0.2, Math.min(1, 0.25 + (0.75 * level) / Math.max(peak, FLOOR * 2)))
}
