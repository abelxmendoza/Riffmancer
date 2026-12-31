import { describe, expect, it } from 'vitest'
import { acousticOnsets, refineWordStart } from './acousticTiming'
import { inspectAlignment } from './alignWords'

describe('acoustic timing', () => {
  it('finds attacks in a sampled waveform without treating silence as speech', () => {
    const rate = 16000
    const signal = new Float32Array(rate * 2)
    for (const start of [0.4, 1.2]) for (let i = 0; i < rate * 0.25; i++) {
      signal[Math.round(start * rate) + i] = 0.3 * Math.sin(2 * Math.PI * 440 * i / rate)
    }
    const onsets = acousticOnsets(signal, rate)
    for (const start of [0.4, 1.2]) expect(onsets.some(onset => Math.abs(onset.at - start) < 0.04)).toBe(true)
    expect(acousticOnsets(new Float32Array(rate), rate)).toEqual([])
  })
  it('leaves ambiguous and distant word starts alone', () => {
    expect(refineWordStart(2, [{ at: 1.97, strength: 1 }, { at: 2.02, strength: 1 }])).toBe(2)
    expect(refineWordStart(2, [{ at: 2.2, strength: 1 }])).toBe(2)
    expect(refineWordStart(2, [{ at: 2.03, strength: 1 }])).toBe(2.03)
  })
  it('reports rejected evidence and acoustic adjustments', () => {
    const chunks = [{ text: 'Hello', timestamp: [1, 1.4] as [number, number] }, { text: 'world', timestamp: [1.6, 2] as [number, number] }]
    const report = inspectAlignment('Hello world', chunks, 3, 5, [{ at: 1.03, strength: 1 }])
    expect(report.ok).toBe(true)
    if (report.ok) {
      expect(report.alignment.times).toEqual([4.03])
      expect(report.alignment.diagnostics.refinedWords).toBe(1)
      expect(report.alignment.diagnostics.meanShiftMs).toBe(30)
    }
    expect(inspectAlignment('Hello', chunks, 0, NaN).ok).toBe(false)
    expect(inspectAlignment('Unrelated words', chunks, 0, 5).ok).toBe(false)
  })
})
