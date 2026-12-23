import { describe, expect, it } from 'vitest'
import { analyzeVocalTake } from './vocalAnalyzer'

const SAMPLE_RATE = 22_050

function synthTone(
  frequency: number,
  durationSeconds: number,
  amplitude = 0.25,
  extraHarmonics: Array<{ freq: number; amp: number }> = [],
): Float32Array {
  const length = Math.floor(durationSeconds * SAMPLE_RATE)
  const out = new Float32Array(length)
  for (let i = 0; i < length; i += 1) {
    const t = i / SAMPLE_RATE
    let value = amplitude * Math.sin(2 * Math.PI * frequency * t)
    for (const h of extraHarmonics) {
      value += h.amp * Math.sin(2 * Math.PI * h.freq * t)
    }
    out[i] = Math.max(-1, Math.min(1, value))
  }
  return out
}

describe('analyzeVocalTake local DSP analyzer', () => {
  it('measures pitch accuracy, in-key percentage, and register on a clean sung A3 tone', () => {
    const samples = synthTone(220.0, 2.5, 0.22, [{ freq: 440, amp: 0.08 }])
    const report = analyzeVocalTake(samples, SAMPLE_RATE, {
      songKey: { root: 9, scale: 'minor' }, // A minor
      genreId: 'post-punk',
    })

    expect(report.pitch.voicedFrames).toBeGreaterThan(5)
    expect(report.pitch.medianHz).toBeCloseTo(220, 0)
    expect(report.pitch.lowNote).toBe('A3')
    expect(report.pitch.highNote).toBe('A3')
    expect(Math.abs(report.pitch.meanCentsOffset)).toBeLessThanOrEqual(4)
    expect(report.pitch.inKeyPercent).toBe(100)
    expect(report.phrasing.phraseCount).toBe(1)
    expect(report.recommendedFx[0].id).toBe('tailored')
    expect(report.recommendedFx[0].slapDelayMs).toBeGreaterThan(0)
  })

  it('detects sharp/flat pitch drift and out-of-key notes honestly', () => {
    // ~25 cents flat of A3 (216.8 Hz)
    const flatA3 = synthTone(216.8, 2.0, 0.2)
    const report = analyzeVocalTake(flatA3, SAMPLE_RATE, {
      songKey: { root: 9, scale: 'minor' },
    })

    expect(report.pitch.meanCentsOffset).toBeLessThan(-15)
    expect(report.pitch.driftMoments.length).toBeGreaterThan(0)
    expect(report.coachingTips.some((tip) => /flat/i.test(tip))).toBe(true)
  })

  it('detects boxy room mud and recommends mud-cut + presence FX', () => {
    // Heavy 300 Hz boxy energy
    const muddy = synthTone(300, 2.0, 0.35)
    const report = analyzeVocalTake(muddy, SAMPLE_RATE)

    expect(report.tone.profile).toBe('Boxy / Muddy')
    expect(report.tone.mudRatio).toBeGreaterThan(0.34)
    expect(report.recommendedFx[0].mudCutDb).toBeLessThanOrEqual(-3)
    expect(report.recommendedFx.some((fx) => fx.id === 'de-mud-presence')).toBe(true)
  })

  it('detects harsh 7 kHz sibilance and recommends de-essing FX', () => {
    // Strong 7.2 kHz sibilant burst mixed with vocal fundamental
    const sibilant = synthTone(220, 2.0, 0.18, [{ freq: 7200, amp: 0.22 }])
    const report = analyzeVocalTake(sibilant, SAMPLE_RATE)

    expect(report.tone.profile).toBe('Bright / Sibilant')
    expect(report.tone.sibilanceRatio).toBeGreaterThan(0.16)
    expect(report.recommendedFx[0].deEssCutDb).toBeLessThanOrEqual(-3.5)
    expect(report.recommendedFx.some((fx) => fx.id === 'de-ess-smooth')).toBe(true)
  })

  it('flags clipping risk when peaks hit near 0 dBFS', () => {
    const hot = synthTone(220, 1.5, 0.98)
    const report = analyzeVocalTake(hot, SAMPLE_RATE)

    expect(report.delivery.clippingRisk).toBe(true)
    expect(report.delivery.profile).toBe('Belted / Loud')
    expect(report.coachingTips.some((tip) => /clipping/i.test(tip))).toBe(true)
  })
})
