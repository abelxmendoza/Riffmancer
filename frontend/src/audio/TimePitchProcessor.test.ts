import { describe, expect, it } from 'vitest'
import { NativeWebAudioTimePitchProcessor } from './TimePitchProcessor'

describe('native linked speed and pitch', () => {
  it('clamps speed and pitch and labels the limitation honestly', () => {
    const processor = new NativeWebAudioTimePitchProcessor()
    const source = { playbackRate: { value: 1 }, detune: { value: 0 } } as AudioBufferSourceNode
    processor.applyToBufferSource(source, { playbackRate: 1.7, pitchSemitones: 9 })
    expect(source.playbackRate.value).toBe(1.5)
    expect(source.detune.value).toBe(600)
    expect(processor.displayName).toBe('Linked speed/pitch · experimental')
    expect(processor.supportsIndependentPitch).toBe(false)
  })
})
