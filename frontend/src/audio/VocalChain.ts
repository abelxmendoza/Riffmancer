export type VocalTonePreset = 'raw' | 'clean' | 'room'

export interface VocalToneSpec {
  id: VocalTonePreset
  label: string
  description: string
  highpassHz: number
  presenceGainDb: number
  compressorThresholdDb: number
  compressorRatio: number
  roomWetGain: number
}

export const VOCAL_TONE_PRESETS: ReadonlyArray<VocalToneSpec> = [
  {
    id: 'raw',
    label: 'Raw / Dry',
    description: 'Unprocessed original microphone capture',
    highpassHz: 0,
    presenceGainDb: 0,
    compressorThresholdDb: 0,
    compressorRatio: 1,
    roomWetGain: 0,
  },
  {
    id: 'clean',
    label: 'Studio Clean',
    description: '80 Hz rumble cut, +2.5 dB vocal presence, and gentle leveling',
    highpassHz: 80,
    presenceGainDb: 2.5,
    compressorThresholdDb: -18,
    compressorRatio: 3,
    roomWetGain: 0,
  },
  {
    id: 'room',
    label: 'Live Room',
    description: 'Studio Clean plus subtle damped room ambience so vocals sit in the mix',
    highpassHz: 80,
    presenceGainDb: 2.5,
    compressorThresholdDb: -18,
    compressorRatio: 3,
    roomWetGain: 0.16,
  },
]

export function getVocalToneSpec(preset: VocalTonePreset): VocalToneSpec {
  return VOCAL_TONE_PRESETS.find((item) => item.id === preset) ?? VOCAL_TONE_PRESETS[0]
}

/**
 * Non-destructive Web Audio vocal playback chain for auditioning user vocal takes.
 * Never mutates the recorded WAV blob; gracefully falls back to direct element playback if AudioContext is unavailable.
 */
export class VocalPlaybackChain {
  private context: AudioContext | null = null
  private source: MediaElementAudioSourceNode | null = null
  private highpass: BiquadFilterNode | null = null
  private presence: BiquadFilterNode | null = null
  private compressor: DynamicsCompressorNode | null = null
  private dryGain: GainNode | null = null
  private wetGain: GainNode | null = null
  private delay: DelayNode | null = null
  private feedback: GainNode | null = null
  private damp: BiquadFilterNode | null = null
  private preset: VocalTonePreset = 'clean'

  attach(element: HTMLAudioElement, preset: VocalTonePreset = 'clean'): boolean {
    if (this.source || typeof window === 'undefined') {
      this.setPreset(preset)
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
      const presence = context.createBiquadFilter()
      presence.type = 'peaking'
      presence.frequency.value = 3200
      presence.Q.value = 1.1
      const compressor = context.createDynamicsCompressor()
      compressor.attack.value = 0.008
      compressor.release.value = 0.16
      const dryGain = context.createGain()
      dryGain.gain.value = 1

      const wetGain = context.createGain()
      const delay = context.createDelay(0.25)
      delay.delayTime.value = 0.042
      const feedback = context.createGain()
      feedback.gain.value = 0.24
      const damp = context.createBiquadFilter()
      damp.type = 'lowpass'
      damp.frequency.value = 2800

      source.connect(highpass)
      highpass.connect(presence)
      presence.connect(compressor)
      compressor.connect(dryGain)
      dryGain.connect(context.destination)

      // Subtle room tail branch
      compressor.connect(delay)
      delay.connect(damp)
      damp.connect(wetGain)
      wetGain.connect(context.destination)
      damp.connect(feedback)
      feedback.connect(delay)

      this.context = context
      this.source = source
      this.highpass = highpass
      this.presence = presence
      this.compressor = compressor
      this.dryGain = dryGain
      this.wetGain = wetGain
      this.delay = delay
      this.feedback = feedback
      this.damp = damp
      this.setPreset(preset)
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
    this.preset = preset
    const spec = getVocalToneSpec(preset)
    if (!this.context || !this.highpass || !this.presence || !this.compressor || !this.wetGain) return
    const now = this.context.currentTime
    this.highpass.frequency.setValueAtTime(spec.highpassHz || 10, now)
    this.presence.gain.setValueAtTime(spec.presenceGainDb, now)
    this.compressor.threshold.setValueAtTime(spec.compressorThresholdDb, now)
    this.compressor.ratio.setValueAtTime(spec.compressorRatio, now)
    this.wetGain.gain.setValueAtTime(spec.roomWetGain, now)
  }

  get currentPreset(): VocalTonePreset {
    return this.preset
  }

  dispose(): void {
    try {
      this.source?.disconnect()
      this.highpass?.disconnect()
      this.presence?.disconnect()
      this.compressor?.disconnect()
      this.dryGain?.disconnect()
      this.wetGain?.disconnect()
      this.delay?.disconnect()
      this.feedback?.disconnect()
      this.damp?.disconnect()
    } catch {
      // Already disconnected.
    }
    if (this.context && this.context.state !== 'closed') {
      void this.context.close().catch(() => undefined)
    }
    this.context = null
    this.source = null
  }
}
