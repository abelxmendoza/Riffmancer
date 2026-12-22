import { describe, expect, it } from 'vitest'
import { beatboxToDrums } from './sampler'

const RATE = 22050

/** A fake beatbox: low thumps (kick), noise bursts (snare), short hiss (hat). */
function groove(bpm: number, bars: number) {
  const step = (60 / bpm / 4) * RATE
  const out = new Float32Array(Math.ceil(step * 16 * bars + RATE))
  let seed = 3
  const noise = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647) * 2 - 1 }
  const add = (at: number, kind: 'kick' | 'snare' | 'hat') => {
    const start = Math.round(at)
    const length = kind === 'kick' ? RATE * 0.25 : kind === 'snare' ? RATE * 0.12 : RATE * 0.04
    let smooth = 0
    for (let i = 0; i < length && start + i < out.length; i++) {
      const env = Math.exp(-i / (length / 4))
      if (kind === 'kick') out[start + i] += 0.9 * env * Math.sin(2 * Math.PI * 60 * (i / RATE))
      else if (kind === 'snare') { smooth += 0.3 * (noise() - smooth); out[start + i] += 0.6 * env * smooth }
      else { const n = noise(); smooth += 0.5 * (n - smooth); out[start + i] += 0.35 * env * (n - smooth) }
    }
  }
  for (let bar = 0; bar < bars; bar++) {
    for (const at of [0, 8]) add((bar * 16 + at) * step, 'kick')
    for (const at of [4, 12]) add((bar * 16 + at) * step, 'snare')
    for (const at of [2, 6, 10, 14]) add((bar * 16 + at) * step, 'hat')
  }
  return out
}

describe('beatbox to drums', () => {
  it('hears kick, snare and hats and folds the bars into one pattern', () => {
    const beat = beatboxToDrums(groove(100, 2), RATE)!
    expect(beat).toBeDefined()
    expect(Math.abs(beat.bpm - 100)).toBeLessThanOrEqual(3)
    expect(beat.pattern.kick).toBe('X.......X.......')
    expect(beat.pattern.snare).toBe('....X.......X...')
    expect(beat.pattern.closedHat).toBe('..x...x...x...x.')
    expect(beat.kit.map((hit) => hit.voice).sort()).toEqual(['closedHat', 'kick', 'snare'])
  })
})
