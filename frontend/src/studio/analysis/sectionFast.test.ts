import { describe, expect, it } from 'vitest'
import { analysisRate, chooseVocalWindow, fastSections } from './sectionFast'

const tone = (rate: number, seconds: number, hz = 220) => Float32Array.from(
  { length: Math.round(rate * seconds) }, (_, i) => 0.2 * Math.sin(2 * Math.PI * hz * i / rate),
)

describe('fast section analysis', () => {
  it('downsamples without changing duration or mutating source channels', () => {
    const source = tone(48000, 1)
    const compact = analysisRate({ sampleRate: 48000, channels: [source] })
    expect(compact.sampleRate).toBe(24000)
    expect(compact.channels[0]).toHaveLength(24000)
    expect(compact.channels[0][15]).toBeCloseTo(source[30], 1)
    expect(source[15]).not.toBe(0)
  })
  it('prefers a voiced window over silence', () => {
    const rate = 24000, signal = new Float32Array(rate * 8)
    signal.set(tone(rate, 4), rate * 4)
    expect(chooseVocalWindow(signal, rate, 0, signal.length, rate * 3)).toBeGreaterThan(rate * 2)
  })
  it('reports progress and keeps silent sections unchanged', () => {
    const progress: number[] = []
    const plan = fastSections({ sampleRate: 48000, channels: [new Float32Array(48000 * 8)] }, [
      { label: 'Verse', start: 0, end: 4 }, { label: 'Chorus', start: 4, end: 8 },
    ], done => progress.push(done))
    expect(progress).toEqual([1, 2])
    expect(plan.every(s => Object.keys(s.changes).length === 0)).toBe(true)
  })
})
