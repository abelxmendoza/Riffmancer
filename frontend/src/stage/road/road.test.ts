import { describe, expect, it } from 'vitest'
import { feelAt, hitsOf, loudnessOf, shapeOf } from '../../rehearse/feel'
import { drumRoad, keyRoad, stringRoad } from './layout'

describe('the road', () => {
  it('puts the lowest string on the left, and a chord on one bar', () => {
    const plan = stringRoad([
      { start: 1, end: 3, midi: 28, velocity: 1, string: 0, fret: 0 }, { start: 1.01, end: 2, midi: 40, velocity: 1, string: 2, fret: 2 },
      { start: 2, end: 2.5, midi: 31, velocity: 1, string: 0, fret: 3 },
    ], [28, 33, 38, 43])
    expect(plan.lanes.map((lane) => lane.label)).toEqual(['E', 'A', 'D', 'G'])
    expect(plan.lanes[0].x).toBeLessThan(plan.lanes[3].x)
    expect(plan.notes.map((note) => note.label)).toEqual(['0', '2', '3'])
    // The long first note stops where the same string is played again.
    expect(plan.notes[0].end).toBeCloseTo(1.97)
    expect(plan.strums).toHaveLength(1)
    expect(plan.strums[0]).toMatchObject({ time: 1, index: 0 })
    expect(plan.strums[0].width).toBeCloseTo(plan.lanes[2].x - plan.lanes[0].x)
  })

  it('gives the kick the whole road and the hands a lane each', () => {
    const plan = drumRoad([{ time: 0, drum: 'kick' }, { time: 0.5, drum: 'snare' }, { time: 0.5, drum: 'hat' }])
    expect(plan.lanes).toHaveLength(2)
    expect(plan.notes.map((note) => note.index)).toEqual([1, 2])
    expect(new Set(plan.notes.map((note) => note.x)).size).toBe(2)
    expect(plan.strums).toEqual([expect.objectContaining({ kick: true, index: 0, width: plan.width })])
  })

  it('lays a piano under every note, with black keys between the white ones', () => {
    const plan = keyRoad([{ start: 0, end: 1, midi: 61, velocity: 1 }, { start: 0, end: 1, midi: 72, velocity: 1 }])
    const at = (midi: number) => plan.keys.find((key) => key.midi === midi)!
    expect(at(61).x).toBeGreaterThan(at(60).x)
    expect(at(61).x).toBeLessThan(at(62).x)
    expect(plan.notes[0].x).toBe(at(61).x)
    expect(plan.notes[1].x).toBe(at(72).x)
    expect(plan.keys.filter((key) => key.label).map((key) => key.label)).toEqual(['C4', 'C5'])
    expect(keyRoad([]).keys.length).toBeGreaterThanOrEqual(24)
  })
})

describe('the feel of the stems', () => {
  it('follows loudness, finds hits, and draws a shape', () => {
    const sound = Float32Array.from({ length: 44100 * 2 }, (_, i) => (i < 44100 ? 0 : 0.5 * Math.sin(i / 100)))
    const level = loudnessOf(sound, 44100)
    expect(level).toHaveLength(100)
    expect(feelAt(level, 0.5)).toBe(0)
    expect(feelAt(level, 1.5)).toBeGreaterThan(0.9)
    const hits = hitsOf(level)
    expect(Math.max(...hits.subarray(0, 49))).toBe(0)
    expect(feelAt(hits, 1.04)).toBeGreaterThan(feelAt(hits, 1.3))
    expect(shapeOf(level, 4).map(Math.round)).toEqual([0, 0, 1, 1])
    expect(loudnessOf(undefined, 44100)).toHaveLength(0)
    expect(feelAt(new Float32Array(0), 3)).toBe(0)
    expect(Math.max(...loudnessOf(new Float32Array(44100), 44100))).toBe(0)
  })
})
