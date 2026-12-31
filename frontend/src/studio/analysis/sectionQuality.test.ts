import { describe, expect, it } from 'vitest'
import { compareWindow, qualityWindows, readTakes, type TimelineSource } from './sectionQuality'

const rate = 24000
const tone = (hz: number, seconds: number) => Float32Array.from({ length: rate * seconds }, (_, i) => 0.2 * Math.sin(2 * Math.PI * hz * i / rate))
const source = (hz: number, start: number, length: number): TimelineSource => ({ sampleRate: rate, channels: [tone(hz, length)], start, offset: 0, length })
const ranges = [{ label: 'Verse', start: 0, end: 6 }]

describe('vocal passage comparison', () => {
  it('combines short picked lines in timeline order and preserves gaps', () => {
    const takes = [source(220, 0, 1.5), source(330, 2, 1.5), source(220, 4, 2)]
    const guide = source(220, 0, 6)
    const windows = qualityWindows(guide, takes, ranges)
    expect(windows).toHaveLength(1)
    const audio = readTakes(windows[0].takes, windows[0].start, windows[0].end, rate)
    expect(audio[Math.round((1.75 - windows[0].start) * rate)]).toBe(0)
    expect(audio.some(x => x !== 0)).toBe(true)
  })
  it('skips silent or nonoverlapping takes', () => {
    expect(qualityWindows(source(220, 0, 6), [source(220, 8, 3)], ranges)).toEqual([])
    const silent = { ...source(220, 0, 6), channels: [new Float32Array(rate * 6)] }
    expect(qualityWindows(source(220, 0, 6), [silent], ranges)).toEqual([])
  })
  it('reports a smaller distance when the rendered sound matches the guide', () => {
    const guide = source(220, 0, 6), take = source(900, 0, 6)
    const window = qualityWindows(guide, [take], ranges)[0]
    const before = readTakes([take], window.start, window.end, rate)
    const after = readTakes([guide], window.start, window.end, rate)
    const result = compareWindow(window, guide, before, after, rate)
    expect(result.after).toBeCloseTo(0)
    expect(result.before).toBeGreaterThan(result.after)
    expect(Number.isFinite(result.levelGap)).toBe(true)
  })
  it('respects source offsets and sample rates', () => {
    const take = { sampleRate: 4, channels: [Float32Array.from([0, 1, 2, 3, 4, 5])], start: 3, offset: 0.5, length: 1 }
    expect([...readTakes([take], 3, 4, 4)]).toEqual([2, 3, 4, 5])
  })
})
