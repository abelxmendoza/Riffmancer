import * as Tone from 'tone'
import type { SectionChanges, SectionFx } from '../analysis/sectionFx'
import { sectionAt } from '../analysis/sectionFx'
import { DriveStage } from '../../beatmaker/engine/DriveStage'
import { MATCH_BANDS } from '../analysis/singerMatch'
import { delaySeconds, type MasterChain, type VocalChain } from '../presets'

/**
 * A vocal effects chain built from Tone.js (MIT) effects. The same builder runs live and in the
 * offline mixdown, so exports sound like what you heard.
 *
 *   in → gate → low cut → high cut → EQ → compressor → de-esser → drive ─┬─ dry ───────────┬→ chorus → delay → reverb → trim → out
 *                                                                       ├─ octave down ───┤
 *                                                                       └─ doubler L / R ─┘
 */
export class VocalChainNode {
  readonly input = new Tone.Gain(1)
  readonly output = new Tone.Volume(0)
  private readonly gate = new Tone.Gate(-100, 0.05)
  private readonly lowCut = new Tone.Filter({ type: 'highpass', frequency: 90, rolloff: -24 })
  private readonly highCut = new Tone.Filter({ type: 'lowpass', frequency: 20000, rolloff: -12 })
  private readonly eq = new Tone.EQ3({ low: 0, mid: 0, high: 0, lowFrequency: 250, highFrequency: 4000 })
  private readonly midBell = new Tone.Filter({ type: 'peaking', frequency: 1500, Q: 0.9, gain: 0 })
  private readonly match = MATCH_BANDS.map((frequency, band) => new Tone.Filter({ type: band === 0 ? 'lowshelf' : band === MATCH_BANDS.length - 1 ? 'highshelf' : 'peaking', frequency: band === 0 ? 170 : band === MATCH_BANDS.length - 1 ? 7700 : frequency, Q: 1.1, gain: 0 }))
  private readonly comp = new Tone.Compressor({ threshold: -18, ratio: 3, attack: 0.01, release: 0.15, knee: 6 })
  private readonly deesser = new Tone.MultibandCompressor({ lowFrequency: 200, highFrequency: 5500, low: { ratio: 1, threshold: 0 }, mid: { ratio: 1, threshold: 0 }, high: { ratio: 1, threshold: 0 } })
  private readonly drive = new DriveStage()
  private readonly dry = new Tone.Gain(1)
  private readonly octave = new Tone.PitchShift({ pitch: -12, windowSize: 0.08 })
  private readonly octaveGain = new Tone.Gain(0)
  private readonly octaveUp = new Tone.PitchShift({ pitch: 12, windowSize: 0.08 })
  private readonly octaveUpGain = new Tone.Gain(0)
  private readonly doubleLeft = new Tone.PitchShift({ pitch: 0.12, windowSize: 0.05, delayTime: 0.018 })
  private readonly doubleRight = new Tone.PitchShift({ pitch: -0.12, windowSize: 0.05, delayTime: 0.027 })
  private readonly doubleLeftPan = new Tone.Panner(-0.85)
  private readonly doubleRightPan = new Tone.Panner(0.85)
  private readonly doubleGain = new Tone.Gain(0)
  private readonly sum = new Tone.Gain(1)
  private readonly chorus = new Tone.Chorus({ frequency: 1.2, delayTime: 3.5, depth: 0.5, wet: 0 }).start()
  private readonly delay = new Tone.FeedbackDelay({ delayTime: 0.25, feedback: 0.2, wet: 0 })
  private readonly pingPong = new Tone.PingPongDelay({ delayTime: 0.25, feedback: 0.2, wet: 0 })
  private readonly reverb = new Tone.Reverb({ decay: 1.6, preDelay: 0.02, wet: 0 })
  private base!: VocalChain
  private bpm = 120
  private sectionKey?: string
  private reverbDecay = 1.6
  private reverbPreDelay = 0.02

  constructor(chain: VocalChain, bpm: number) {
    this.input.chain(this.gate, this.lowCut, this.highCut, this.eq, this.midBell, ...this.match, this.comp, this.deesser, this.drive.input)
    this.drive.output.connect(this.dry)
    this.drive.output.chain(this.octave, this.octaveGain)
    this.drive.output.chain(this.octaveUp, this.octaveUpGain)
    this.drive.output.chain(this.doubleLeft, this.doubleLeftPan, this.doubleGain)
    this.drive.output.chain(this.doubleRight, this.doubleRightPan, this.doubleGain)
    this.dry.connect(this.sum)
    this.octaveGain.connect(this.sum)
    this.octaveUpGain.connect(this.sum)
    this.doubleGain.connect(this.sum)
    this.sum.chain(this.chorus, this.delay, this.pingPong, this.reverb, this.output)
    this.update(chain, bpm)
  }

  /** Resolves when the reverb impulse is ready (needed before an offline render). */
  get ready(): Promise<void> {
    return this.reverb.ready
  }

  update(chain: VocalChain, bpm: number) {
    this.base = chain
    this.bpm = bpm
    this.sectionKey = undefined
    this.gate.threshold = chain.gate ? chain.gateThreshold : -100
    this.lowCut.frequency.value = chain.lowCut
    this.highCut.frequency.value = Math.min(20000, chain.highCut)
    this.eq.low.value = chain.low
    this.eq.high.value = chain.high
    this.midBell.frequency.value = chain.midFreq
    this.midBell.gain.value = chain.mid
    this.match.forEach((band, index) => { band.gain.value = chain.match?.[index] ?? 0 })
    this.comp.threshold.value = chain.compThreshold
    this.comp.ratio.value = chain.compRatio
    this.comp.attack.value = chain.compAttack
    this.comp.release.value = chain.compRelease
    this.deesser.high.threshold.value = -6 - 34 * chain.deess
    this.deesser.high.ratio.value = 1 + 11 * chain.deess
    // Vocals keep their top end under the grit; the type picks the character.
    this.drive.set({ amount: chain.drive, type: chain.driveType, tone: 0.85, mix: chain.driveMix })
    this.octaveGain.gain.value = chain.octaveDown * 0.8
    this.octaveUpGain.gain.value = (chain.octaveUp ?? 0) * 0.8
    this.doubleGain.gain.value = chain.doubler * 0.7
    this.chorus.wet.value = chain.chorus * 0.7
    const time = delaySeconds(chain.delayTime, bpm)
    const active = chain.pingPong ? this.pingPong : this.delay
    const idle = chain.pingPong ? this.delay : this.pingPong
    active.delayTime.value = time
    active.feedback.value = chain.delayFeedback
    active.wet.value = chain.delayMix
    idle.wet.value = 0
    this.reverb.wet.value = chain.reverbMix
    if (chain.reverbDecay !== this.reverbDecay || chain.reverbPreDelay !== this.reverbPreDelay) {
      this.reverbDecay = chain.reverbDecay
      this.reverbPreDelay = chain.reverbPreDelay
      this.reverb.decay = chain.reverbDecay
      this.reverb.preDelay = chain.reverbPreDelay
    }
    this.output.volume.value = chain.output
  }

  /** Keep a fixed drive shape available for section blend automation. */
  configureSections(enabled: boolean) {
    const c = this.base
    this.drive.set({ amount: enabled ? (c.drive || 0.35) : c.drive, type: c.driveType, tone: 0.85, mix: c.driveMix })
    if (enabled && !c.drive) this.drive.set({ amount: 0.35, type: c.driveType, tone: 0.85, mix: 0 })
  }

  /** Smooth section parameters. Room decay and the drive shape remain on the base chain. */
  private sectionSound(changes: SectionChanges, time: number) {
    const c = { ...this.base, ...changes }
    const target = (param: { cancelScheduledValues: (time: number) => unknown; setTargetAtTime: (value: number, time: number, constant: number) => unknown }, value: number) => {
      param.cancelScheduledValues(time)
      param.setTargetAtTime(value, time, 0.025)
    }
    target(this.eq.high, c.high)
    target(this.comp.ratio, c.compRatio)
    target(this.comp.threshold, c.compThreshold)
    target(this.comp.attack, c.compAttack)
    target(this.reverb.wet, c.reverbMix)
    target(this.chorus.wet, c.chorus * 0.7)
    target(this.doubleGain.gain, c.doubler * 0.7)
    target(this.octaveGain.gain, c.octaveDown * 0.8)
    target(this.octaveUpGain.gain, (c.octaveUp ?? 0) * 0.8)
    this.drive.blendAt(changes.driveMix ?? (this.base.drive ? this.base.driveMix : 0), time)
    const active = c.pingPong ? this.pingPong : this.delay
    active.delayTime.cancelScheduledValues(time)
    active.delayTime.setValueAtTime(delaySeconds(c.delayTime, this.bpm), time)
    target(active.feedback, c.delayFeedback)
    target(active.wet, c.delayMix)
  }

  /** Live transport calls this on seeks, loops and section changes. */
  sectionAt(plan: readonly SectionFx[] | undefined, seconds: number, time: number) {
    const section = sectionAt(plan, seconds)
    const key = section ? JSON.stringify(section) : 'base'
    if (key === this.sectionKey) return
    this.sectionKey = key
    this.sectionSound(section?.changes ?? {}, time)
  }

  /** Schedule the same changes in an offline export, including gaps and the final return to base. */
  renderSections(plan: readonly SectionFx[] | undefined, duration: number) {
    if (!plan?.length) return
    const boundaries = [...new Set([0, ...plan.flatMap(s => [s.start, s.end])])]
      .filter(t => Number.isFinite(t) && t >= 0 && t < duration).sort((a, b) => a - b)
    for (const time of boundaries) this.sectionSound(sectionAt(plan, time)?.changes ?? {}, time)
  }

  dispose() {
    for (const node of [this.input, this.gate, this.lowCut, this.highCut, this.eq, this.midBell, ...this.match, this.comp, this.deesser, this.drive, this.dry, this.octave, this.octaveGain, this.octaveUp, this.octaveUpGain, this.doubleLeft, this.doubleRight, this.doubleLeftPan, this.doubleRightPan, this.doubleGain, this.sum, this.chorus, this.delay, this.pingPong, this.reverb, this.output]) node.dispose()
  }
}

/** Master bus: glue compressor → tilt EQ → drive → limiter → master fader. */
export class MasterBus {
  readonly input = new Tone.Gain(1)
  readonly output = new Tone.Volume(0)
  private readonly glue = new Tone.Compressor({ threshold: -14, ratio: 2, attack: 0.03, release: 0.25, knee: 10 })
  private readonly tilt = new Tone.EQ3({ low: 0, mid: 0, high: 0, lowFrequency: 180, highFrequency: 6000 })
  private readonly drive = new Tone.Volume(0)
  private readonly limiter = new Tone.Limiter(-1)

  constructor(chain: MasterChain, volume: number) {
    this.input.chain(this.glue, this.tilt, this.drive, this.limiter, this.output)
    this.update(chain, volume)
  }

  update(chain: MasterChain, volume: number) {
    this.glue.threshold.value = chain.glueThreshold
    this.glue.ratio.value = chain.glueRatio
    this.tilt.low.value = chain.low
    this.tilt.high.value = chain.high
    this.drive.volume.value = chain.drive
    this.limiter.threshold.value = chain.ceiling
    this.output.volume.value = volume
  }

  dispose() {
    for (const node of [this.input, this.glue, this.tilt, this.drive, this.limiter, this.output]) node.dispose()
  }
}
