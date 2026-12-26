import { clampPitch, clampSpeed } from '../practice/store'

export interface TimePitchSettings {
  playbackRate: number
  pitchSemitones: number
}

/**
 * Replaceable boundary for time-stretching and pitch-shifting engines.
 * Current implementation uses native Web Audio playbackRate/detune (zero external LGPL/GPL runtime).
 * A future SoundTouchJS AudioWorklet can implement this same interface without changing project formats.
 */
export interface TimePitchProcessor {
  readonly engineName: string
  readonly displayName: string
  readonly supportsIndependentPitch: boolean
  applyToBufferSource(source: AudioBufferSourceNode, settings: TimePitchSettings): void
  applyToMediaElement(element: HTMLMediaElement, settings: TimePitchSettings): void
}

export class NativeWebAudioTimePitchProcessor implements TimePitchProcessor {
  readonly engineName = 'native-webaudio-rate'
  readonly displayName = 'Linked speed/pitch · experimental'
  readonly supportsIndependentPitch = false

  applyToBufferSource(source: AudioBufferSourceNode, settings: TimePitchSettings): void {
    source.playbackRate.value = clampSpeed(settings.playbackRate)
    if (source.detune) {
      source.detune.value = clampPitch(settings.pitchSemitones) * 100
    }
  }

  applyToMediaElement(element: HTMLMediaElement, settings: TimePitchSettings): void {
    const rate = clampSpeed(settings.playbackRate)
    const pitchFactor = 2 ** (clampPitch(settings.pitchSemitones) / 12)
    if (settings.pitchSemitones === 0) {
      if ('preservesPitch' in element) {
        (element as HTMLMediaElement & { preservesPitch: boolean }).preservesPitch = true
      }
      element.playbackRate = rate
    } else {
      if ('preservesPitch' in element) {
        (element as HTMLMediaElement & { preservesPitch: boolean }).preservesPitch = false
      }
      element.playbackRate = Math.max(0.25, Math.min(2.0, rate * pitchFactor))
    }
  }
}

export const defaultTimePitchProcessor: TimePitchProcessor = new NativeWebAudioTimePitchProcessor()
