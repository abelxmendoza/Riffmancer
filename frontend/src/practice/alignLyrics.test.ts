import { describe, expect, it } from 'vitest'
import { alignLinesToMyTakes, alignLyricsToVoice } from './alignLyrics'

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

describe('alignLinesToMyTakes', () => {
  const four = [0, 1, 2, 3].map(index => ({ syllables: 6, breakBefore: index === 0 ? 2 as const : 0 as const }))
  it('moves the lines you sang to where you sang them and keeps the rest', () => {
    // Your take starts at 10 s in the song; you sang lines 1 and 2 at 13 s and 17 s.
    const take = stem([[3, 5], [7, 9]], 12)
    const result = alignLinesToMyTakes(four, [2, 12, 15, 30], [{ start: 10, channel: take, rate }])!
    expect(result.moved).toBe(2)
    expect(result.times[0]).toBe(2)
    expect(result.times[1]).toBeCloseTo(13, 1)
    expect(result.times[2]).toBeCloseTo(17, 1)
    expect(result.times[3]).toBe(30)
  })
  it('uses one take at a time where takes overlap, and skips one-line redos', () => {
    const long = stem([[2, 4], [6, 8], [10, 12], [14, 16]], 18)
    const overlap = stem([[0, 3]], 6)
    const result = alignLinesToMyTakes(four, [], [{ start: 0, channel: long, rate }, { start: 5, channel: overlap, rate, only: 1 }])!
    expect(result.times.map(time => Math.round(time))).toEqual([2, 6, 10, 14])
  })
  it('lines up separate takes on their own and leaves the gap between them alone', () => {
    const early = stem([[1, 4]], 6)
    const late = stem([[3, 5]], 6)
    const result = alignLinesToMyTakes(four, [2, 12, 22, 32], [{ start: 0, channel: early, rate }, { start: 30, channel: late, rate }])!
    expect(result.moved).toBe(2)
    expect(result.times[0]).toBeCloseTo(1, 1)
    expect(result.times.slice(1, 3)).toEqual([12, 22])
    expect(result.times[3]).toBeCloseTo(33, 1)
  })
  it('gives nothing without full takes', () => {
    expect(alignLinesToMyTakes(four, [], [])).toBeUndefined()
    expect(alignLinesToMyTakes(four, [], [{ start: 0, channel: stem([[1, 2]], 3), rate, only: 0 }])).toBeUndefined()
  })
})
