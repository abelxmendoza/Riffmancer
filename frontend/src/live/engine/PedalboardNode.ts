import * as Tone from 'tone'
import { VocalChainNode } from '../../studio/engine/chain'
import { pedalChain, type PedalParams, type PedalPreset } from '../pedalboard'

/**
 * Real-time vocal pedalboard: pitch/formant/robot colour → existing Studio
 * VocalChainNode (gate, EQ, compression, drive, doubler, chorus, delay,
 * reverb) → limiter/feedback guard. Browser pitch shifting is granular and
 * formant/robot are filter/ring-mod approximations — labelled in the UI,
 * not a true vocoder or hardware pedal.
 */
export class PedalboardNode {
  readonly input = new Tone.Gain(1)
  readonly output = new Tone.Gain(1)
  private readonly pitch = new Tone.PitchShift({ pitch: 0, windowSize: 0.06 })
  private readonly pitchWet = new Tone.Gain(0)
  private readonly dry = new Tone.Gain(1)
  private readonly formant = new Tone.Filter({ type: 'peaking', frequency: 900, Q: 1.2, gain: 0 })
  private readonly robotOsc = new Tone.Oscillator(55, 'square')
  private readonly robotGain = new Tone.Gain(0)
  private readonly sum = new Tone.Gain(1)
  private chain: VocalChainNode
  private readonly limiter = new Tone.Limiter(-2)

  constructor(preset: PedalPreset, params: PedalParams, bpm: number) {
    this.chain = new VocalChainNode(pedalChain(preset, params), bpm)
    this.input.connect(this.dry)
    this.input.chain(this.pitch, this.pitchWet)
    this.dry.connect(this.sum)
    this.pitchWet.connect(this.sum)
    // Ring-mod colour: oscillator modulates a gain the voice passes through.
    this.robotOsc.connect(this.robotGain.gain as unknown as Tone.ToneAudioNode)
    this.robotOsc.start()
    this.sum.chain(this.formant, this.robotGain, this.chain.input)
    this.chain.output.chain(this.limiter, this.output)
    this.update(preset, params, bpm)
  }

  update(preset: PedalPreset, params: PedalParams, bpm: number) {
    this.pitch.pitch = params.pitch
    const wet = params.pitch === 0 ? 0 : 1
    this.pitchWet.gain.value = wet
    this.dry.gain.value = wet ? 0.25 : 1
    this.formant.frequency.value = 900 + params.formant * 700
    this.formant.gain.value = params.formant * 8
    this.robotGain.gain.value = 1 - params.robot * 0.65
    this.chain.update(pedalChain(preset, params), bpm)
  }

  dispose() {
    this.robotOsc.stop()
    for (const node of [this.input, this.output, this.pitch, this.pitchWet, this.dry, this.formant, this.robotOsc, this.robotGain, this.sum, this.chain, this.limiter]) node.dispose()
  }
}
