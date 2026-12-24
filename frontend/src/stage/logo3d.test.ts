import { describe, expect, it } from 'vitest'
import { logoBlocks } from './logo3d'

describe('logoBlocks', () => {
  const paint = (size: number, lit: [number, number][]) => {
    const data = new Uint8ClampedArray(size * size * 4)
    for (const [column, row] of lit) data.set([170, 240, 50, 255], (row * size + column) * 4)
    return data
  }
  it('makes a block for each lit pixel and none for the dark ones', () => {
    expect(logoBlocks(paint(10, [[5, 2], [1, 4]]), 10)).toHaveLength(2)
    expect(logoBlocks(paint(10, []), 10)).toHaveLength(0)
  })
  it('bulges the middle toward you, and moves only the jaw', () => {
    const [side, middle, chin, letter] = logoBlocks(paint(100, [[50, 30], [22, 30], [50, 70], [20, 85]]), 100)
    expect(middle.z).toBeGreaterThan(side.z)
    expect([middle.jaw, chin.jaw, letter.jaw]).toEqual([0, 1, 0])
  })
})
