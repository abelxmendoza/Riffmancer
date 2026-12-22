import { describe, expect, it } from 'vitest'
import { resolveStemGain } from '../audio/SharedStemTransport'
import { controlsForStemPreset, detectStemPreset } from './stemPresets'

describe('stem focus presets', () => {
  it('mutes bass cleanly for bass rehearsal', () => {
    const controls = controlsForStemPreset('mute-bass')
    expect(resolveStemGain('bass', controls)).toBe(0)
    expect(resolveStemGain('drums', controls)).toBe(1)
    expect(resolveStemGain('vocals', controls)).toBe(1)
    expect(detectStemPreset(controls)).toBe('mute-bass')
  })

  it('solos bass and lowers vocals accurately', () => {
    const soloBass = controlsForStemPreset('solo-bass')
    expect(resolveStemGain('bass', soloBass)).toBe(1)
    expect(resolveStemGain('vocals', soloBass)).toBe(0)
    expect(resolveStemGain('drums', soloBass)).toBe(0)
    expect(detectStemPreset(soloBass)).toBe('solo-bass')

    const vocalsDown = controlsForStemPreset('vocals-down')
    expect(resolveStemGain('vocals', vocalsDown)).toBeCloseTo(0.35)
    expect(resolveStemGain('other', vocalsDown)).toBe(1)
    expect(detectStemPreset(vocalsDown)).toBe('vocals-down')

    const soloVocals = controlsForStemPreset('solo-vocals')
    expect(resolveStemGain('vocals', soloVocals)).toBe(1)
    expect(resolveStemGain('drums', soloVocals)).toBe(0)
    expect(detectStemPreset(soloVocals)).toBe('solo-vocals')

    const vocalBoost = controlsForStemPreset('vocal-boost')
    expect(resolveStemGain('vocals', vocalBoost)).toBe(1)
    expect(resolveStemGain('drums', vocalBoost)).toBeCloseTo(0.7)
    expect(detectStemPreset(vocalBoost)).toBe('vocal-boost')
  })
})
