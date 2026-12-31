import { describe, expect, it } from 'vitest'
import { activeTake, clipEnd, type Clip } from './project'
import { autoValueAt } from './automation'
import { balanceChoruses, chorusLevels, smoothChorusJoins } from './chorusPolish'
import type { ChorusRegion } from './chorusClone'
import { parseVocalAsk } from './vocalCheck'

const clip = (id: string, start: number, length: number, offset: number): Clip => ({
  id, start, length, offset, activeTakeId: id, takes: [{ id, audioId: id, name: id, duration: 20, createdAt: 1 }],
})
const region = (id: number, start: number, end: number): ChorusRegion => ({ id, name: 'Chorus', start, end, lines: [] })

describe('chorus polish', () => {
  it('routes a request to build the chorus from the singer’s takes', () => {
    expect(parseVocalAsk('Fret, build my chorus from my takes')).toEqual({ kind: 'polish-choruses' })
  })
  it('crossfades different takes without shifting their source alignment or modifying originals', () => {
    const clips = [clip('a', 1, 1, 0), clip('b', 2, 1, 0.5)]
    const next = smoothChorusJoins(clips, [region(0, 1, 4)])
    expect(next[0].fadeOut).toBeCloseTo(0.025)
    expect(next[1].fadeIn).toBeCloseTo(0.025)
    expect(next[1].start - next[1].offset).toBeCloseTo(clips[1].start - clips[1].offset)
    expect(clipEnd(next[1])).toBeCloseTo(clipEnd(clips[1]))
    expect(activeTake(next[1]).audioId).toBe('b')
    expect(clips[1].start).toBe(2)
  })
  it('leaves gaps, continuous recordings and non-chorus edits alone', () => {
    const clips = [clip('a', 1, 1, 0), clip('a', 2, 1, 1), clip('b', 4, 1, 0.5)]
    expect(smoothChorusJoins(clips, [region(0, 1, 6)])).toEqual(clips)
    expect(smoothChorusJoins([clips[0], clip('b', 2, 1, 0.5)], [])).toEqual([clips[0], clip('b', 2, 1, 0.5)])
  })
  it('measures only recorded vocal clips and ignores silence', () => {
    const loud = new Float32Array(24000 * 2).fill(0.1), silent = new Float32Array(24000 * 2)
    const clips = [clip('a', 1, 2, 0), clip('b', 5, 2, 0)]
    const levels = chorusLevels(clips, [region(0, 1, 3), region(1, 5, 7)], c => ({ rate: 24000, samples: c.id === 'a' ? loud : silent }))
    expect(levels).toHaveLength(1)
    expect(levels[0].db).toBeCloseTo(-20)
  })
  it('balances conservatively and preserves automation outside choruses', () => {
    const original = [{ time: 0, db: -2 }, { time: 20, db: -1 }]
    const result = balanceChoruses(original, [{ id: 0, start: 2, end: 5, db: -30 }, { id: 1, start: 10, end: 14, db: -15 }])
    expect(result.changes.map(c => c.db)).toEqual([4, -4])
    expect(autoValueAt(result.points, 1)).toBeCloseTo(autoValueAt(original, 1))
    expect(autoValueAt(result.points, 7)).toBeCloseTo(autoValueAt(original, 7))
    expect(autoValueAt(result.points, 3) - autoValueAt(original, 3)).toBeCloseTo(4)
    expect(original).toHaveLength(2)
  })
})
