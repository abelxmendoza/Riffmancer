import * as Tone from 'tone'
import { driveCurve, driveMakeup, driveToneHz, type DriveType } from '../../audio/drive'

export interface DriveSettings {
  amount: number
  type?: DriveType
  /** 0 dark, 1 bright. */
  tone?: number
  /** How much of the distorted signal to blend with the clean one (1 = all distorted). */
  mix?: number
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
  private readonly shaper = new Tone.WaveShaper(driveCurve('distortion', 0), 2048)
  private readonly tone = new Tone.Filter({ type: 'lowpass', frequency: 12000, rolloff: -12 })
  private readonly wet = new Tone.Gain(0)
  private key = ''

  constructor(settings: DriveSettings = { amount: 0 }) {
    this.shaper.oversample = '2x'
    this.input.connect(this.clean)
    this.input.chain(this.shaper, this.tone, this.wet)
    this.clean.connect(this.output)
    this.wet.connect(this.output)
    this.set(settings)
  }

  set({ amount, type = 'distortion', tone = 0.75, mix = 1 }: DriveSettings) {
    const on = amount > 0.001
    const key = `${type}:${amount.toFixed(3)}`
    if (on && key !== this.key) { this.shaper.curve = driveCurve(type, amount); this.key = key }
    const blend = on ? Math.max(0, Math.min(1, mix)) : 0
    this.clean.gain.value = 1 - blend
    this.wet.gain.value = blend * driveMakeup(type, amount)
    this.tone.frequency.value = driveToneHz(tone)
  }

  dispose() {
    for (const node of [this.input, this.output, this.clean, this.shaper, this.tone, this.wet]) node.dispose()
  }
}
