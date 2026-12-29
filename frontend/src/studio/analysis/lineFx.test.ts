import { describe, expect, it } from 'vitest'
import { analyzeLineFx, describeLineFx, splitPhrases, swapLinePreset, tweakLine } from './lineFx'
import { NATURAL } from '../presets'

const RATE = 22050

function syllable(freq: number, seconds: number): Float32Array {
  const out = new Float32Array(Math.round(seconds * RATE))
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE
    const shape = Math.min(1, t / 0.008) * Math.min(1, (seconds - t) / 0.015)
    let value = 0
    for (let h = 1; h <= 8; h++) value += Math.sin(2 * Math.PI * freq * h * t) / h
    out[i] = 0.3 * shape * value
  }
  return out
}

function place(out: Float32Array, slice: Float32Array, at: number) {
  out.set(slice, Math.round(at * RATE))
}

/** Three lines with breaths between: plain, chopped ma-ma-ma-mala, plain. */
function song(): Float32Array {
  const out = new Float32Array(14 * RATE)
  for (let i = 0; i < 6; i++) place(out, syllable(196 + i * 20, 0.32), 0.5 + i * 0.45)
  const ma = syllable(220, 0.1)
  for (let hit = 0; hit < 4; hit++) place(out, ma, 5 + hit * 0.125)
  for (let i = 0; i < 5; i++) place(out, syllable(262 - i * 15, 0.32), 5.6 + i * 0.45)
  for (let i = 0; i < 6; i++) place(out, syllable(175 + i * 18, 0.32), 9.5 + i * 0.45)
  return out
}

describe('line splitting', () => {
  it('cuts phrases at breaths when there are no lyric times', () => {
    const windows = splitPhrases(song(), RATE)
    expect(windows).toHaveLength(3)
    expect(windows[0].from).toBeCloseTo(0.5, 1)
    expect(windows[1].from).toBeCloseTo(5, 1)
    expect(windows[2].from).toBeCloseTo(9.5, 1)
    expect(windows[0].end).toBeLessThanOrEqual(windows[1].start + 0.01)
  })

  it('lyric times win over silence', () => {
    const windows = splitPhrases(song(), RATE, [0.5, 5, 9.5])
    expect(windows).toHaveLength(3)
    expect(windows[1].from).toBeCloseTo(5, 1)
  })

  it('silence splits into nothing', () => {
    expect(splitPhrases(new Float32Array(RATE * 4), RATE)).toEqual([])
  })
})

describe('per-line effects plan', () => {
  it('detects each line separately, chop on the chopped line only', () => {
    const signal = song()
    const windows = splitPhrases(signal, RATE)
    const plan = analyzeLineFx({ sampleRate: RATE, channels: [signal] }, windows, ['one', 'ma mala', 'three'])
    expect(plan).toHaveLength(3)
    expect(plan[1].words).toBe('ma mala')
    expect(plan[1].match?.chop?.hits).toBe(4)
    expect(plan[0].match?.chop).toBeUndefined()
    expect(plan.every((entry) => entry.chain && entry.source === 'detected')).toBe(true)
    expect(describeLineFx(plan[1])).toMatch(/Line 2 .*chop 4×/)
  })

  it('swap and tweak touch one line only, originals unchanged', () => {
    const signal = song()
    const plan = analyzeLineFx({ sampleRate: RATE, channels: [signal] }, splitPhrases(signal, RATE))
    const swapped = swapLinePreset(plan, 0, 'From another song', { ...NATURAL, reverbMix: 0.5 })
    expect(swapped[0].source).toBe('swapped')
    expect(swapped[0].chain?.reverbMix).toBe(0.5)
    expect(swapped[1]).toEqual(plan[1])
    const tweaked = tweakLine(swapped, 1, { delayMix: 0.33 })
    expect(tweaked[1].source).toBe('tweaked')
    expect(tweaked[1].chain?.delayMix).toBe(0.33)
    expect(plan[1].chain?.delayMix).not.toBe(0.33)
  })
})
