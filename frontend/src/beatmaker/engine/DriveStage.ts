import * as Tone from 'tone'
import { driveCurve, driveMakeup, driveToneHz, type DriveType } from '../../audio/drive'

export interface DriveSettings {
  amount: number
  type?: DriveType
  /** 0 dark, 1 bright. */
  tone?: number
  /** How much of the distorted signal to blend with the clean one (1 = all distorted). */
  mix?: number
  /** Hz cut below before the distortion: keeps high-gain chugs tight instead of flubby (0 = off). */
  tight?: number
  /** A speaker-cabinet roll-off after the distortion (steeper top cut), like a mic'd guitar amp. */
  cab?: boolean
}

/**
 * A distortion pedal: clean and distorted paths side by side, so the blend can keep a bass's low
 * end solid under the grit.
 *
 *   input ─┬─ clean ──────────────────────────┬→ output
 *          └─ shaper (type, amount) → tone → wet ─┘
 */
export class DriveStage {
  readonly input = new Tone.Gain(1)
  readonly output = new Tone.Gain(1)
  private readonly clean = new Tone.Gain(1)
  private readonly tighten = new Tone.Filter({ type: 'highpass', frequency: 10, rolloff: -12 })
  private readonly shaper = new Tone.WaveShaper(driveCurve('distortion', 0), 2048)
  private readonly tone = new Tone.Filter({ type: 'lowpass', frequency: 12000, rolloff: -12 })
  /** Cabinet voicing after the amp: speaker thump around 110 Hz, a dip where raw distortion fizzes. */
  private readonly body = new Tone.Filter({ type: 'peaking', frequency: 110, Q: 0.9, gain: 0 })
  private readonly fizz = new Tone.Filter({ type: 'peaking', frequency: 3600, Q: 1.1, gain: 0 })
  private readonly wet = new Tone.Gain(0)
  private key = ''
  private makeup = 1

  constructor(settings: DriveSettings = { amount: 0 }) {
    this.shaper.oversample = '2x'
    this.input.connect(this.clean)
    this.input.chain(this.tighten, this.shaper, this.tone, this.body, this.fizz, this.wet)
    this.clean.connect(this.output)
    this.wet.connect(this.output)
    this.set(settings)
  }

  set({ amount, type = 'distortion', tone = 0.75, mix = 1, tight = 0, cab = false }: DriveSettings) {
    const on = amount > 0.001
    const key = `${type}:${amount.toFixed(3)}`
    if (on && key !== this.key) { this.shaper.curve = driveCurve(type, amount); this.key = key }
    const blend = on ? Math.max(0, Math.min(1, mix)) : 0
    this.makeup = driveMakeup(type, amount)
    this.clean.gain.value = 1 - blend
    this.wet.gain.value = blend * driveMakeup(type, amount)
    this.tone.frequency.value = driveToneHz(tone)
    this.tighten.frequency.value = tight > 20 ? Math.min(1200, tight) : 10
    const rolloff = cab ? -24 : -12
    if (this.tone.rolloff !== rolloff) this.tone.rolloff = rolloff
    // A mic'd 4x12: more chest, less fizz. Only for guitar amps (cab on), so bass and drums keep their shape.
    this.body.gain.value = cab ? 5 : 0
    this.fizz.gain.value = cab ? -6 * Math.min(1, amount * 1.2) : 0
  }

  /** Smooth the clean/drive blend without replacing the waveshaper during playback. */
  blendAt(mix: number, time: number) {
    const blend = Math.max(0, Math.min(1, mix))
    this.clean.gain.cancelScheduledValues(time)
    this.wet.gain.cancelScheduledValues(time)
    this.clean.gain.setTargetAtTime(1 - blend, time, 0.025)
    this.wet.gain.setTargetAtTime(blend * this.makeup, time, 0.025)
  }

  dispose() {
    for (const node of [this.input, this.output, this.clean, this.tighten, this.shaper, this.tone, this.body, this.fizz, this.wet]) node.dispose()
  }
}
