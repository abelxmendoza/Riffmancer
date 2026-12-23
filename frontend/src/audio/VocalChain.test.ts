import { describe, expect, it } from 'vitest'
import { STYLE_VOCAL_FX_PRESETS } from '../practice/vocalFx'
import { getVocalToneSpec, VOCAL_TONE_PRESETS } from './VocalChain'

describe('VocalChain presets and custom FX recipes', () => {
  it('defines dry, studio clean, live room, and curated genre/fix vocal FX recipes', () => {
    expect(VOCAL_TONE_PRESETS.map((p) => p.id)).toEqual(['raw', 'clean', 'room'])
    expect(STYLE_VOCAL_FX_PRESETS.length).toBeGreaterThanOrEqual(8)

    const raw = getVocalToneSpec('raw')
    expect(raw.highpassHz).toBe(0)
    expect(raw.presenceGainDb).toBe(0)
    expect(raw.roomWetGain).toBe(0)

    const clean = getVocalToneSpec('clean')
    expect(clean.highpassHz).toBe(80)
    expect(clean.presenceGainDb).toBeGreaterThan(0)
    expect(clean.compressorRatio).toBeGreaterThan(1)

    const slap = getVocalToneSpec('post-punk-slap')
    expect(slap.slapDelayMs).toBeGreaterThan(80)
    expect(slap.slapDelayWet).toBeGreaterThan(0)

    const grit = getVocalToneSpec('grit-punch')
    expect(grit.saturationAmount).toBeGreaterThan(0)
  })
})
