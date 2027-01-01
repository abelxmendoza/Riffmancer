import { describe, expect, it } from 'vitest'
import { clampPedalParams, getPedalPreset, midiAction, midiKey, pedalChain, pedalKey, PEDAL_PRESETS, stepPreset } from './pedalboard'

describe('vocal pedalboard presets', () => {
  it('has Clean plus the five Ángel Negr0 stomps, params in range', () => {
    expect(PEDAL_PRESETS.map((p) => p.id)).toEqual(['clean', 'phantom', 'demon', 'cyberpunk', 'darkwave', 'industrial'])
    for (const preset of PEDAL_PRESETS) {
      expect(clampPedalParams(preset.params)).toEqual(preset.params)
      const chain = pedalChain(preset, preset.params)
      expect(chain.reverbMix).toBe(preset.params.reverbMix)
      expect(chain.delayMix).toBe(preset.params.delayMix)
    }
    expect(getPedalPreset('demon').params.pitch).toBeLessThan(0)
    expect(getPedalPreset('cyberpunk').description).toContain('not a true vocoder')
    expect(getPedalPreset('nope').id).toBe('clean')
  })

  it('clamps tweaks and steps presets with wrap', () => {
    expect(clampPedalParams({ pitch: -99, reverbMix: 9 }).pitch).toBe(-12)
    expect(clampPedalParams({ pitch: -99, reverbMix: 9 }).reverbMix).toBe(0.85)
    expect(stepPreset('industrial', 1).id).toBe('clean')
    expect(stepPreset('clean', -1).id).toBe('industrial')
  })

  it('maps keyboard 1-6 and space bypass', () => {
    expect(pedalKey('1')).toEqual({ presetId: 'clean' })
    expect(pedalKey('6')).toEqual({ presetId: 'industrial' })
    expect(pedalKey(' ')).toEqual({ bypass: true })
    expect(pedalKey('x')).toBeUndefined()
  })

  it('maps MIDI foot controller messages, ignoring releases', () => {
    expect(midiKey([0xb0, 64, 127])).toBe('0:cc:64')
    expect(midiKey([0x90, 60, 100])).toBe('0:note:60')
    expect(midiKey([0xb0, 64, 0])).toBeUndefined()
    const map = { '0:cc:64': 'next' as const, '0:note:60': 'preset:demon' as const }
    expect(midiAction(map, [0xb0, 64, 127])).toBe('next')
    expect(midiAction(map, [0x90, 60, 90])).toBe('preset:demon')
    expect(midiAction(map, [0xb0, 65, 127])).toBeUndefined()
  })
})
