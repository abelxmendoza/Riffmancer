import { describe, expect, it } from 'vitest'
import { alignLyricsToVoice } from './alignLyrics'

const rate = 8000
function stem(spans: [number, number][], duration: number) {
  const samples = new Float32Array(rate * duration)
  for (const [start, end] of spans) for (let i = Math.round(start * rate); i < end * rate; i++) {
    samples[i] = 0.45 * Math.sin(2 * Math.PI * 220 * i / rate)
  }
  return samples
}
const lines = [0, 1, 2].map(index => ({ syllables: 6, breakBefore: index === 0 ? 2 as const : 0 as const }))
describe('alignLyricsToVoice', () => {
  it('uses vocal entrances after the intro and across instrumental gaps', () => {
    const samples = stem([[3, 5], [6, 8], [12, 14]], 18)
    const times = alignLyricsToVoice(lines, [samples], rate)!
    expect(times).toHaveLength(3)
    expect(times[0]).toBeCloseTo(3, 1)
    expect(times[1]).toBeCloseTo(6, 1)
    expect(times[2]).toBeCloseTo(12, 1)
  })
  it('uses power across channels even with opposite phase', () => {
    const samples = stem([[2, 4], [5, 7], [8, 10]], 12)
    const inverse = samples.map(x => -x)
    expect(alignLyricsToVoice(lines, [samples, inverse], rate)).toEqual(alignLyricsToVoice(lines, [samples], rate))
  })
  it('returns no estimate for silence or invalid input', () => {
    expect(alignLyricsToVoice(lines, [new Float32Array(rate * 3)], rate)).toBeUndefined()
    expect(alignLyricsToVoice(lines, [], rate)).toBeUndefined()
    expect(alignLyricsToVoice([], [stem([[1, 2]], 3)], rate)).toBeUndefined()
  })
})
