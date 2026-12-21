import { describe, expect, it } from 'vitest'
import { macroValue, MACROS, setMacro } from './macros'
import { VOCAL_PRESETS } from './presets'

const chain = VOCAL_PRESETS[0].chain

describe('vocal macros', () => {
  it('reads back what it sets, for every knob', () => {
    for (const { id } of MACROS) {
      for (const value of [0, 0.25, 0.8, 1]) {
        const next = { ...chain, ...setMacro(chain, id, value) }
        expect(macroValue(next, id)).toBeCloseTo(value, 1)
      }
    }
  })
  it('keeps the delay-to-reverb balance of the preset', () => {
    const base = { ...chain, reverbMix: 0.4, delayMix: 0.2 }
    const next = setMacro(base, 'space', 0.8)
    expect(next.delayMix).toBeCloseTo(0.4)
  })
  it('brings delay in when the reverb was off', () => {
    const next = setMacro({ ...chain, reverbMix: 0, delayMix: 0 }, 'space', 0.5)
    expect(next.delayMix).toBeCloseTo(0.3)
  })
  it('stays in range', () => {
    const next = setMacro({ ...chain, doubler: 0.1, chorus: 0.9 }, 'width', 1)
    expect(next.chorus).toBeLessThanOrEqual(1)
  })
})
