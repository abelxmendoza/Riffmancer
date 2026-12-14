import { describe, expect, it } from 'vitest'
import { BANDS, bandAt, bandLevels, fft, integratedLoudness, peakDb } from './measure'
import { masterGainFor, mixSummary, planMix, type PartAnalysis } from './plan'
import { limit } from './limit'

const RATE = 48000
const sine = (hz: number, amp: number, seconds = 3, rate = RATE) => Float32Array.from({ length: Math.round(seconds * rate) }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / rate))

describe('loudness (BS.1770)', () => {
  it('reads a full-scale 997 Hz sine in one channel as about -3 LUFS', () => {
    expect(integratedLoudness([sine(997, 1)], RATE)).toBeCloseTo(-3.01, 1)
  })
  it('is 6 dB lower at half the amplitude, and works at 44.1 kHz', () => {
    expect(integratedLoudness([sine(997, 0.5)], RATE)).toBeCloseTo(-9.03, 1)
    expect(integratedLoudness([sine(997, 1, 3, 44100)], 44100)).toBeCloseTo(-3.01, 1)
  })
  it('weights low bass down like the ear does', () => {
    expect(integratedLoudness([sine(30, 1)], RATE)).toBeLessThan(integratedLoudness([sine(997, 1)], RATE) - 3)
  })
  it('gates out silence', () => {
    const half = new Float32Array(RATE * 6)
    half.set(sine(997, 1), 0)
    expect(integratedLoudness([half], RATE)).toBeCloseTo(-3.01, 0)
    expect(integratedLoudness([new Float32Array(RATE)], RATE)).toBe(-70)
  })
})

describe('spectrum', () => {
  it('fft finds a pure tone', () => {
    const n = 64
    const re = Float64Array.from({ length: n }, (_, i) => Math.cos((2 * Math.PI * 4 * i) / n))
    const im = new Float64Array(n)
    fft(re, im)
    expect(Math.round(re[4])).toBe(32)
    expect(Math.abs(re[5])).toBeLessThan(1e-9)
  })
  it('puts a tone in its 1/3-octave band at about -3 dB', () => {
    const levels = bandLevels([sine(1000, 1, 2)], RATE)
    const band = bandAt(1000)
    expect(levels[band]).toBeGreaterThan(-4.5)
    expect(levels[band]).toBeLessThan(-2)
    expect(levels[bandAt(4000)]).toBeLessThan(levels[band] - 30)
  })
})

function part(lufs: number, peaks: [number, number][]): PartAnalysis {
  const bands = BANDS.map(() => -60)
  for (const [hz, db] of peaks) bands[bandAt(hz)] = db
  return { lufs, bands }
}

describe('mix plan', () => {
  const flat = { drums: 1, bass: 1, chords: 1, lead: 1 }

  it('balances parts against the drums by genre', () => {
    const plan = planMix({ drums: part(-12, [[63, -10]]), bass: part(-12, [[100, -10]]), chords: part(-12, [[500, -12]]), lead: part(-12, [[2000, -12]]) }, 'metal', flat)
    // Metal: guitars as loud as the drums sound (drums read 4 LU low), bass and melody 3 dB under.
    expect(plan.levels.chords).toBe(1)
    expect(20 * Math.log10(plan.levels.drums)).toBeCloseTo(-4, 0)
    expect(20 * Math.log10(plan.levels.bass)).toBeCloseTo(-3, 0)
    expect(plan.notes.join(' ')).toMatch(/turned the chords up 4 dB against the drums/)
  })

  it('dips the bass at the kick note when they share a band', () => {
    const plan = planMix({ drums: part(-12, [[63, -8]]), bass: part(-14, [[63, -9], [125, -12]]) }, 'post-punk', flat)
    expect(plan.eq.bass?.dip).toMatchObject({ hz: 63, db: -3 })
    expect(plan.notes.join(' ')).toMatch(/kick and bass were fighting around 63 Hz/)
  })

  it('cuts the low end out of chords and melody when there is a bass', () => {
    const plan = planMix({ drums: part(-12, [[63, -8]]), bass: part(-14, [[100, -9]]), chords: part(-14, [[80, -14], [400, -10]]) }, 'punk', flat)
    expect(plan.eq.chords?.lowCut).toBe(110)
    expect(plan.notes.join(' ')).toMatch(/low end out of the chords below 110 Hz/)
  })

  it('carves presence space for the melody', () => {
    const plan = planMix({ drums: part(-12, [[63, -8]]), chords: part(-12, [[2500, -10]]), lead: part(-14, [[2500, -12]]) }, 'house', flat)
    expect(plan.eq.chords?.dip?.hz).toBeCloseTo(2520, -2)
  })

  it('leaves silence alone and sets release loudness', () => {
    expect(planMix({}, 'metal', flat).notes[0]).toMatch(/nothing loud enough/)
    expect(masterGainFor(-20)).toBe(6)
    expect(masterGainFor(-40)).toBe(12)
    expect(masterGainFor(-70)).toBe(0)
    expect(mixSummary({ eq: {}, masterDb: 0, notes: [] })).toMatch(/-14 LUFS/)
  })
})

describe('limiter', () => {
  it('keeps peaks under the ceiling without touching quiet audio', () => {
    const loud = sine(100, 2, 1)
    const out = limit([loud], RATE, -1)
    expect(peakDb(out)).toBeLessThanOrEqual(-0.99)
    const quiet = sine(100, 0.2, 1)
    expect(limit([quiet], RATE, -1)[0][1000]).toBeCloseTo(quiet[1000], 6)
  })
})

describe('mix requests', () => {
  it.each(['fix my mix', 'mix it for me', 'master it', 'it sounds muddy', 'balance the levels', 'auto mix'])('hears "%s"', async (ask) => {
    const { MIX_REQUEST } = await import('./request')
    expect(MIX_REQUEST.test(ask)).toBe(true)
  })
  it.each(['make a metal song', 'heavier chorus', 'mix up the drums'])('ignores "%s"', async (ask) => {
    const { MIX_REQUEST } = await import('./request')
    expect(MIX_REQUEST.test(ask)).toBe(false)
  })
})
