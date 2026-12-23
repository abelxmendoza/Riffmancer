import { findVocalFxPreset, STYLE_VOCAL_FX_PRESETS, type VocalFxRecipe } from '../practice/vocalFx'

export type VocalTonePreset = 'raw' | 'clean' | 'room'

export const VOCAL_TONE_PRESETS: ReadonlyArray<VocalFxRecipe> = STYLE_VOCAL_FX_PRESETS.slice(0, 3)

export function getVocalToneSpec(preset: VocalTonePreset | string): VocalFxRecipe {
  return findVocalFxPreset(preset)
}

function makeSaturationCurve(amount: number): Float32Array<ArrayBuffer> {
  const n = 512
  const curve = new Float32Array(new ArrayBuffer(n * 4))
  if (amount <= 0.001) {
    for (let i = 0; i < n; i += 1) curve[i] = (2 * i) / (n - 1) - 1
    return curve
  }
  const drive = 1 + amount * 14
  const norm = Math.tanh(drive)
  for (let i = 0; i < n; i += 1) {
    const x = (2 * i) / (n - 1) - 1
    curve[i] = Math.tanh(x * drive) / norm
  }
  return curve
}

/**
 * Non-destructive Web Audio vocal playback chain for auditioning user vocal takes.
 * Supports quick presets and custom analyzer-generated VocalFxRecipe chains:
 * HPF -> Mud Cut (320 Hz) -> Presence (3.2 kHz) -> De-Ess (7.2 kHz) -> Saturation -> Compressor
 * -> Dry + Slapback Delay + Damped Room Ambience.
 * Never mutates the recorded WAV blob; falls back cleanly if AudioContext is unavailable.
 */
export class VocalPlaybackChain {
  private context: AudioContext | null = null
  private source: MediaElementAudioSourceNode | null = null
  private highpass: BiquadFilterNode | null = null
  private mudCut: BiquadFilterNode | null = null
  private presence: BiquadFilterNode | null = null
  private deEsser: BiquadFilterNode | null = null
  private saturator: WaveShaperNode | null = null
  private compressor: DynamicsCompressorNode | null = null
  private dryGain: GainNode | null = null
  private slapDelay: DelayNode | null = null
  private slapTone: BiquadFilterNode | null = null
  private slapWet: GainNode | null = null
  private roomDelay: DelayNode | null = null
  private roomFeedback: GainNode | null = null
  private roomDamp: BiquadFilterNode | null = null
  private roomWet: GainNode | null = null
  private recipe: VocalFxRecipe = findVocalFxPreset('clean')

  attach(element: HTMLAudioElement, presetOrRecipe: VocalTonePreset | VocalFxRecipe = 'clean'): boolean {
    const target = typeof presetOrRecipe === 'string' ? findVocalFxPreset(presetOrRecipe) : presetOrRecipe
    if (this.source || typeof window === 'undefined') {
      this.setRecipe(target)
      return Boolean(this.source)
    }
    const Ctor = window.AudioContext
      ?? (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return false
    try {
      const context = new Ctor()
      const source = context.createMediaElementSource(element)

      const highpass = context.createBiquadFilter()
      highpass.type = 'highpass'

      const mudCut = context.createBiquadFilter()
      mudCut.type = 'peaking'
      mudCut.frequency.value = 320
      mudCut.Q.value = 1.2

      const presence = context.createBiquadFilter()
      presence.type = 'peaking'
      presence.frequency.value = 3200
      presence.Q.value = 1.1

      const deEsser = context.createBiquadFilter()
      deEsser.type = 'peaking'
      deEsser.frequency.value = 7200
      deEsser.Q.value = 2.0

      const saturator = context.createWaveShaper()
      saturator.oversample = '2x'

      const compressor = context.createDynamicsCompressor()
      compressor.attack.value = 0.008
      compressor.release.value = 0.16

      const dryGain = context.createGain()
      dryGain.gain.value = 1

      // Slapback delay branch (post-punk / rock / indie vocal echo)
      const slapDelay = context.createDelay(0.5)
      const slapTone = context.createBiquadFilter()
      slapTone.type = 'lowpass'
      slapTone.frequency.value = 3400
      const slapWet = context.createGain()

      // Damped room ambience branch
      const roomDelay = context.createDelay(0.25)
      roomDelay.delayTime.value = 0.042
      const roomFeedback = context.createGain()
      roomFeedback.gain.value = 0.24
      const roomDamp = context.createBiquadFilter()
      roomDamp.type = 'lowpass'
      roomDamp.frequency.value = 2800
      const roomWet = context.createGain()

      source.connect(highpass)
      highpass.connect(mudCut)
      mudCut.connect(presence)
      presence.connect(deEsser)
      deEsser.connect(saturator)
      saturator.connect(compressor)

      compressor.connect(dryGain)
      dryGain.connect(context.destination)

      compressor.connect(slapDelay)
      slapDelay.connect(slapTone)
      slapTone.connect(slapWet)
      slapWet.connect(context.destination)

      compressor.connect(roomDelay)
      roomDelay.connect(roomDamp)
      roomDamp.connect(roomWet)
      roomWet.connect(context.destination)
      roomDamp.connect(roomFeedback)
      roomFeedback.connect(roomDelay)

      this.context = context
      this.source = source
      this.highpass = highpass
      this.mudCut = mudCut
      this.presence = presence
      this.deEsser = deEsser
      this.saturator = saturator
      this.compressor = compressor
      this.dryGain = dryGain
      this.slapDelay = slapDelay
      this.slapTone = slapTone
      this.slapWet = slapWet
      this.roomDelay = roomDelay
      this.roomFeedback = roomFeedback
      this.roomDamp = roomDamp
      this.roomWet = roomWet

      this.setRecipe(target)
      return true
    } catch {
      return false
    }
  }

  resume(): void {
    if (this.context && this.context.state === 'suspended') {
      void this.context.resume().catch(() => undefined)
    }
  }

  setPreset(preset: VocalTonePreset): void {
    this.setRecipe(findVocalFxPreset(preset))
  }

  setRecipe(recipe: VocalFxRecipe): void {
    this.recipe = recipe
    if (!this.context || !this.highpass || !this.mudCut || !this.presence || !this.deEsser || !this.saturator || !this.compressor || !this.slapDelay || !this.slapWet || !this.roomWet) {
      return
    }
    const now = this.context.currentTime
    this.highpass.frequency.setValueAtTime(recipe.highpassHz || 10, now)
    this.mudCut.gain.setValueAtTime(recipe.mudCutDb, now)
    this.presence.gain.setValueAtTime(recipe.presenceGainDb, now)
    this.deEsser.gain.setValueAtTime(recipe.deEssCutDb, now)
    this.saturator.curve = makeSaturationCurve(recipe.saturationAmount)
    this.compressor.threshold.setValueAtTime(recipe.compressorThresholdDb, now)
    this.compressor.ratio.setValueAtTime(Math.max(1, recipe.compressorRatio), now)
    this.slapDelay.delayTime.setValueAtTime(Math.max(0.01, Math.min(0.45, recipe.slapDelayMs / 1000)), now)
    this.slapWet.gain.setValueAtTime(recipe.slapDelayMs > 0 ? recipe.slapDelayWet : 0, now)
    this.roomWet.gain.setValueAtTime(recipe.roomWetGain, now)
  }

  get currentRecipe(): VocalFxRecipe {
    return this.recipe
  }

  dispose(): void {
    const nodes = [
      this.source,
      this.highpass,
      this.mudCut,
      this.presence,
      this.deEsser,
      this.saturator,
      this.compressor,
      this.dryGain,
      this.slapDelay,
      this.slapTone,
      this.slapWet,
      this.roomDelay,
      this.roomFeedback,
      this.roomDamp,
      this.roomWet,
    ]
    for (const node of nodes) {
      try { node?.disconnect() } catch { /* already disconnected */ }
    }
    if (this.context && this.context.state !== 'closed') {
      void this.context.close().catch(() => undefined)
    }
    this.context = null
    this.source = null
  }
}
