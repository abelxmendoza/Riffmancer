import { describe, expect, it } from 'vitest'
import { likeSingerChain, singerWidth } from './singerSound'
import { NATURAL } from '../presets'

const rate = 8000
const tone = (phase = 0) => Float32Array.from({ length: rate * 2 }, (_, i) => 0.4 * Math.sin(2 * Math.PI * 220 * i / rate + phase))

describe('singerWidth', () => {
  it('is 0 for one voice in the middle and grows when the sides differ', () => {
    const one = tone()
    expect(singerWidth([one, one], rate)).toBeCloseTo(0, 2)
    expect(singerWidth([one], rate)).toBe(0)
    expect(singerWidth([tone(), tone(1)], rate)).toBeGreaterThan(0.3)
  })
})

describe('likeSingerChain', () => {
  it('softens S sounds and adds a double, wider for a wide singer, never less than you had', () => {
    const narrow = likeSingerChain(NATURAL, 0)
    const wide = likeSingerChain(NATURAL, 0.5)
    expect(narrow.deess).toBeGreaterThanOrEqual(0.6)
    expect(narrow.doubler).toBeCloseTo(0.25)
    expect(wide.doubler).toBeGreaterThan(narrow.doubler)
    expect(likeSingerChain({ ...NATURAL, doubler: 0.9, deess: 0.8 }, 0).doubler).toBe(0.9)
  })
})
