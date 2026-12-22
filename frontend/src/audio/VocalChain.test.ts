import { describe, expect, it } from 'vitest'
import { getVocalToneSpec, VOCAL_TONE_PRESETS } from './VocalChain'

describe('VocalChain presets', () => {
  it('defines dry, studio clean, and live room non-destructive playback presets', () => {
    expect(VOCAL_TONE_PRESETS.map((p) => p.id)).toEqual(['raw', 'clean', 'room'])

    const raw = getVocalToneSpec('raw')
    expect(raw.highpassHz).toBe(0)
    expect(raw.presenceGainDb).toBe(0)
    expect(raw.roomWetGain).toBe(0)

    const clean = getVocalToneSpec('clean')
    expect(clean.highpassHz).toBe(80)
    expect(clean.presenceGainDb).toBeGreaterThan(0)
    expect(clean.compressorRatio).toBeGreaterThan(1)
    expect(clean.roomWetGain).toBe(0)

    const room = getVocalToneSpec('room')
    expect(room.highpassHz).toBe(80)
    expect(room.roomWetGain).toBeGreaterThan(0)
  })
})
