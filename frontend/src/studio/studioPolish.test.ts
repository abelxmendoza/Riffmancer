import { describe, expect, it } from 'vitest'
import { NATURAL } from './presets'
import { studioPolish } from './studioPolish'
import { describeVocal, sanitizeChain } from './vocalSound'

describe('studio polish and octave effects', () => {
  it('smooths dynamics while keeping the reference space and layers', () => {
    const source = { ...NATURAL, delayMix: 0.3, delayTime: '4n' as const, octaveUp: 0.2, reverbMix: 0.4, match: Array(8).fill(2) }
    const polished = studioPolish(source)
    expect(polished.compRatio).toBeGreaterThanOrEqual(4)
    expect(polished.deess).toBeGreaterThanOrEqual(0.45)
    expect(polished).toMatchObject({ delayMix: 0.3, delayTime: '4n', octaveUp: 0.2, reverbMix: 0.4, match: source.match })
    expect(source.compRatio).toBe(NATURAL.compRatio)
  })
  it('supports and bounds octave-up layers in saved and described chains', () => {
    expect(sanitizeChain({ octaveUp: 5 }).octaveUp).toBe(1)
    expect(sanitizeChain({}).octaveUp).toBe(0)
    expect(describeVocal('octave up with echo').chain.octaveUp).toBeGreaterThan(0)
  })
})
