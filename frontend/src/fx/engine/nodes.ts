import * as Tone from 'tone'
import {
  clampAcid,
  clampDrive,
  clampGatedReverb,
  type AcidParams,
  type DriveStageParams,
  type GatedReverbParams,
} from '../params'

/**
 * Tone.js implementations of the Phase D effects, behind the parameter
 * interface in fx/params.ts (the seam a Faust WASM node would occupy).
 * Each effect is an insert with input/output gains and a bypass for A/B.
 */

abstract class Insert {
  readonly input = new Tone.Gain(1)
  readonly output = new Tone.Gain(1)
  protected readonly dry = new Tone.Gain(0)
  protected readonly wet = new Tone.Gain(1)
  private bypassed = false

  protected wireWet(...nodes: Tone.ToneAudioNode[]) {
    this.input.connect(this.dry)
    this.dry.connect(this.output)
    this.input.chain(...nodes, this.wet, this.output)
  }

  /** A/B: true routes dry only, so Abel can hear exactly what the effect adds. */
  setBypass(bypass: boolean) {
    this.bypassed = bypass
    this.dry.gain.rampTo(bypass ? 1 : 0, 0.02)
    this.wet.gain.rampTo(bypass ? 0 : 1, 0.02)
  }

  get isBypassed() {
    return this.bypassed
  }

  dispose() {
    for (const node of [this.input, this.output, this.dry, this.wet]) node.dispose()
  }
}

/**
 * Acid ladder approximation: saturation into two cascaded 24 dB lowpass
 * stages (4 poles total) with high resonance, cutoff swept by an input
 * envelope follower. Not a true Moog ladder (no per-stage feedback
 * nonlinearity), but the squelch character — resonant peak riding the
 * envelope — is the audible point.
 */
export class AcidLadder extends Insert {
  private readonly saturator = new Tone.Distortion({ distortion: 0.3, oversample: '2x', wet: 1 })
  private readonly stage1 = new Tone.Filter({ type: 'lowpass', frequency: 300, rolloff: -24, Q: 8 })
  private readonly stage2 = new Tone.Filter({ type: 'lowpass', frequency: 300, rolloff: -24, Q: 2 })
  private readonly follower = new Tone.Follower({ smoothing: 0.05 })
  private readonly envScale = new Tone.Gain(0)
  private readonly trim = new Tone.Gain(0.9)
  private params: AcidParams

  constructor(params: AcidParams) {
    super()
    this.params = clampAcid(params)
    this.wireWet(this.saturator, this.stage1, this.stage2, this.trim)
    // Envelope follower taps the input and adds to both stage cutoffs.
    this.input.connect(this.follower)
    this.follower.chain(this.envScale)
    this.envScale.connect(this.stage1.frequency)
    this.envScale.connect(this.stage2.frequency)
    this.apply(this.params)
  }

  apply(params: AcidParams) {
    this.params = clampAcid(params)
    const p = this.params
    this.saturator.distortion = p.saturation
    this.saturator.wet.value = p.saturation > 0.02 ? 1 : 0
    for (const stage of [this.stage1, this.stage2]) stage.frequency.value = p.cutoff
    this.stage1.Q.value = p.resonance
    // Follower outputs ~0..1; scale to Hz of sweep above base cutoff.
    this.envScale.gain.value = p.cutoff * (2 ** p.envOctaves - 1) * p.amount
    this.setBypass(p.amount <= 0.01)
  }

  override dispose() {
    super.dispose()
    for (const node of [this.saturator, this.stage1, this.stage2, this.follower, this.envScale, this.trim]) {
      node.dispose()
    }
  }
}

/**
 * Gated reverb send: reverb tail through a noise gate, so the room
 * blooms then chops instead of decaying — the batcave/industrial vocal
 * and 80s drum sound. Insert form; amount blends wet under dry.
 */
export class GatedReverb extends Insert {
  private readonly reverb = new Tone.Reverb({ decay: 1.8, preDelay: 0.018, wet: 1 })
  private readonly gate = new Tone.Gate({ threshold: -32, smoothing: 0.08 })
  private readonly sendGain = new Tone.Gain(0)
  private params: GatedReverbParams

  constructor(params: GatedReverbParams) {
    super()
    this.params = clampGatedReverb(params)
    // Dry always passes; wet is a send mixed back in.
    this.input.connect(this.output)
    this.input.chain(this.sendGain, this.reverb, this.gate, this.output)
    this.apply(this.params)
  }

  apply(params: GatedReverbParams) {
    this.params = clampGatedReverb(params)
    const p = this.params
    this.reverb.decay = p.decay
    this.reverb.preDelay = p.preDelayMs / 1000
    this.gate.threshold = p.thresholdDb
    this.sendGain.gain.rampTo(this.isBypassed ? 0 : p.amount * 0.9, 0.03)
  }

  override setBypass(bypass: boolean) {
    // Send-style: bypass only kills the wet path, dry is untouched.
    this.sendGain.gain.rampTo(bypass ? 0 : this.params.amount * 0.9, 0.02)
    super.setBypass(bypass)
    this.dry.gain.value = 0
    this.wet.gain.value = 1
  }

  override dispose() {
    super.dispose()
    for (const node of [this.reverb, this.gate, this.sendGain]) node.dispose()
  }
}

/**
 * Drive stage with parallel blend: tighten (high-pass) → distortion →
 * cab low-pass, mixed against clean dry so industrial bass keeps its
 * fundamental and metal vocals keep intelligibility.
 */
export class DriveStage extends Insert {
  private readonly tighten = new Tone.Filter({ type: 'highpass', frequency: 90, rolloff: -12 })
  private readonly distortion = new Tone.Distortion({ distortion: 0.5, oversample: '4x', wet: 1 })
  private readonly cab = new Tone.Filter({ type: 'lowpass', frequency: 5200, rolloff: -24 })
  private readonly drivenGain = new Tone.Gain(0)
  private readonly cleanGain = new Tone.Gain(1)
  private params: DriveStageParams

  constructor(params: DriveStageParams) {
    super()
    this.params = clampDrive(params)
    this.input.connect(this.cleanGain)
    this.cleanGain.connect(this.output)
    this.input.chain(this.tighten, this.distortion, this.cab, this.drivenGain, this.output)
    this.apply(this.params)
  }

  apply(params: DriveStageParams) {
    this.params = clampDrive(params)
    const p = this.params
    this.tighten.frequency.value = p.tightenHz
    this.distortion.distortion = p.amount
    this.cab.frequency.value = p.cabHz
    const on = !this.isBypassed && p.amount > 0.01
    this.drivenGain.gain.rampTo(on ? p.blend : 0, 0.03)
    this.cleanGain.gain.rampTo(on ? 1 - p.blend * 0.7 : 1, 0.03)
  }

  override setBypass(bypass: boolean) {
    super.setBypass(bypass)
    this.dry.gain.value = 0
    this.wet.gain.value = 1
    this.apply(this.params)
  }

  override dispose() {
    super.dispose()
    for (const node of [this.tighten, this.distortion, this.cab, this.drivenGain, this.cleanGain]) node.dispose()
  }
}
