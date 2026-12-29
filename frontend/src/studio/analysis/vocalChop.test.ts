import { describe, expect, it } from 'vitest'
import { applyChopPattern, detectChopPattern } from './vocalChop'

const RATE = 22050

/** One sung syllable: buzzy tone with a fast attack and a gated end. */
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

function place(out: Float32Array, slice: Float32Array, atSeconds: number, gain = 1) {
  const start = Math.round(atSeconds * RATE)
  for (let i = 0; i < slice.length && start + i < out.length; i++) out[start + i] += slice[i] * gain
}

/** "ma-ma-ma-mala": the same slice repeated 4× every 125 ms, then the word carries on. */
function chopped(): Float32Array {
  const out = new Float32Array(6 * RATE)
  const ma = syllable(220, 0.1)
  for (const base of [0.5, 3]) {
    for (let hit = 0; hit < 4; hit++) place(out, ma, base + hit * 0.125)
    place(out, syllable(262, 0.35), base + 4 * 0.125)
    place(out, syllable(196, 0.4), base + 1.1)
  }
  return out
}

/** Ordinary singing: different syllables, no repeats. */
function plain(): Float32Array {
  const out = new Float32Array(6 * RATE)
  ;[196, 247, 294, 220, 330, 262, 175, 392].forEach((freq, index) => {
    place(out, syllable(freq, 0.3), 0.4 + index * 0.65)
  })
  return out
}

/** A delay: each repeat is the whole phrase again, quieter every time, tails overlapping. */
function delayed(): Float32Array {
  const dry = new Float32Array(6 * RATE)
  place(dry, syllable(220, 0.28), 0.5)
  place(dry, syllable(262, 0.28), 2.5)
  const out = new Float32Array(dry)
  const lag = Math.round(0.3 * RATE)
  for (let i = lag; i < out.length; i++) out[i] += 0.45 * out[i - lag]
  return out
}

describe('vocal chop extraction', () => {
  it('hears ma-ma-ma-mala: count, spacing and grid', () => {
    const pattern = detectChopPattern(chopped(), RATE, 120)
    expect(pattern).toBeDefined()
    expect(pattern!.hits).toBe(4)
    expect(pattern!.repeats).toBe(3)
    expect(pattern!.spacingSeconds).toBeCloseTo(0.125, 2)
    expect(pattern!.grid).toBe('16th')
    expect(pattern!.confidence).toBe('high')
    expect(pattern!.runs.length).toBeGreaterThanOrEqual(2)
    expect(pattern!.reading).toMatch(/repeated 4× every 12\d ms \(16th at 120 BPM\)/)
  })

  it('finds no chop in ordinary singing', () => {
    expect(detectChopPattern(plain(), RATE, 120)).toBeUndefined()
    expect(detectChopPattern(new Float32Array(RATE * 4), RATE)).toBeUndefined()
  })

  it('does not mistake a fading delay for a chop', () => {
    expect(detectChopPattern(delayed(), RATE, 120)).toBeUndefined()
  })

  it('re-plays the pattern on your own vocal and keeps the dry take untouched', () => {
    const mine = new Float32Array(3 * RATE)
    place(mine, syllable(175, 0.12), 0.4)
    place(mine, syllable(233, 0.5), 0.65)
    const before = new Float32Array(mine)
    const pattern = detectChopPattern(chopped(), RATE, 120)!
    const out = applyChopPattern(mine, RATE, pattern)
    expect(mine).toEqual(before)
    // Three extra hits of 125 ms are inserted before the take carries on.
    expect(out.length).toBe(mine.length + 3 * Math.round(0.125 * RATE))
    // The chopped version itself reads back as a chop.
    expect(detectChopPattern(out, RATE, 120)?.hits).toBeGreaterThanOrEqual(3)
  })

  it('says so when there is nothing to chop', () => {
    const pattern = detectChopPattern(chopped(), RATE)!
    expect(() => applyChopPattern(new Float32Array(RATE), RATE, pattern)).toThrow(/clear syllable/)
  })
})
