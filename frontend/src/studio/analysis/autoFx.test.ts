import { describe, expect, it } from 'vitest'
import { NATURAL } from '../presets'
import { acceptableFx, fxCandidates, suggestSectionFx } from './autoFx'
import { parseVocalAsk } from '../vocalCheck'
import type { VoicePrint } from './singerMatch'
import type { TimelineSource } from './sectionQuality'

const print = (high: number, punch = 5, tail?: number): VoicePrint => ({
  tone: [-20, -18, -17, -15, high, high - 5, high - 12], punch, tail, level: -20,
})

describe('automatic vocal FX suggestions', () => {
  it('bounds suggestions and leaves unmeasured room settings alone', () => {
    const candidates = fxCandidates(NATURAL, print(-40, 20), print(-10, 1))
    expect(candidates).toHaveLength(2)
    for (const c of candidates) {
      expect(Math.abs(c.high! - NATURAL.high)).toBeLessThanOrEqual(4)
      expect(c.compRatio).toBeLessThanOrEqual(12)
      expect(c.reverbMix).toBeUndefined()
    }
    expect(fxCandidates(NATURAL, print(-20, 5, -10), print(-10, 5, -2))[0].reverbMix).toBeDefined()
  })
  it('rejects negligible improvements, clipping and invalid samples', () => {
    expect(acceptableFx(5, 4.8, new Float32Array([0.1]))).toBe(false)
    expect(acceptableFx(5, 4, new Float32Array([1]))).toBe(false)
    expect(acceptableFx(5, 4, new Float32Array([NaN]))).toBe(false)
    expect(acceptableFx(5, 4, new Float32Array([0.4]))).toBe(true)
  })
  it('recognizes requests for suggestions without applying them', () => {
    expect(parseVocalAsk('Fret, suggest vocal effects')).toEqual({ kind: 'suggest-fx' })
    expect(parseVocalAsk('optimize my vocal chain')).toEqual({ kind: 'suggest-fx' })
  })
  it('selects a candidate only after rendering a closer sound', async () => {
    const rate = 24000
    const signal = (brightness: number) => Float32Array.from({ length: rate * 3 }, (_, i) =>
      0.1 * Math.sin(2 * Math.PI * 220 * i / rate) + brightness * Math.sin(2 * Math.PI * 3500 * i / rate))
    const guide: TimelineSource = { sampleRate: rate, channels: [signal(0.08)], start: 0, offset: 0, length: 3 }
    const take: TimelineSource = { ...guide, channels: [signal(0.01)] }
    const plan = [{ label: 'Verse', start: 0, end: 3, changes: {}, notes: [] }]
    const result = await suggestSectionFx([{ label: 'Verse', start: 0, end: 3, takes: [take] }], guide, NATURAL, plan,
      async chain => chain.high === NATURAL.high ? signal(0.01) : signal(0.08))
    expect(result.passages[0].changed).toBe(true)
    expect(result.passages[0].after).toBeLessThan(result.passages[0].before)
    expect(result.plan[0].notes).toContain('Fret suggestion')
    expect(plan[0].changes).toEqual({})
  })
  it('keeps existing settings when rendered candidates do not improve', async () => {
    const rate = 24000
    const samples = Float32Array.from({ length: rate * 3 }, (_, i) => 0.1 * Math.sin(2 * Math.PI * 220 * i / rate))
    const source: TimelineSource = { sampleRate: rate, channels: [samples], start: 0, offset: 0, length: 3 }
    const plan = [{ label: 'Verse', start: 0, end: 3, changes: {}, notes: ['Original'] }]
    const result = await suggestSectionFx([{ label: 'Verse', start: 0, end: 3, takes: [source] }], source, NATURAL, plan, async (_, dry) => dry)
    expect(result.passages[0].changed).toBe(false)
    expect(result.plan).toEqual(plan)
    expect(result.plan).not.toBe(plan)
  })
})
