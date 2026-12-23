import { describe, expect, it } from 'vitest'
import { fitPhrases, lyricLines, singingPhrases, timeLyrics } from './lyricTiming'

const RATE = 8000

/** A fake vocal stem: a tone during each [start, end] span, near-silence elsewhere. */
function vocal(spans: [number, number][], seconds: number) {
  const samples = new Float32Array(Math.round(seconds * RATE))
  for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() - 0.5) * 0.002
  for (const [start, end] of spans) {
    for (let i = Math.round(start * RATE); i < Math.round(end * RATE); i++) samples[i] = 0.5 * Math.sin((2 * Math.PI * 220 * i) / RATE)
  }
  return samples
}

describe('lyricLines', () => {
  it('drops blank lines and Suno section tags', () => {
    expect(lyricLines('[Verse 1]\nFirst line\n\n(Chorus)\n  Second line  \n[Outro]')).toEqual(['First line', 'Second line'])
  })
})

describe('singingPhrases', () => {
  it('finds each sung phrase and joins short breaths', () => {
    const phrases = singingPhrases(vocal([[1, 3], [3.2, 4], [6, 8]], 10), RATE)
    expect(phrases).toHaveLength(2)
    expect(phrases[0].start).toBeCloseTo(1, 1)
    expect(phrases[0].end).toBeCloseTo(4, 1)
    expect(phrases[1].start).toBeCloseTo(6, 1)
  })

  it('finds nothing in silence', () => {
    expect(singingPhrases(new Float32Array(RATE * 2), RATE)).toEqual([])
  })
})

describe('fitPhrases', () => {
  it('merges the phrases across the smallest breaks when there are too many', () => {
    const fit = fitPhrases([{ start: 0, end: 1 }, { start: 1.5, end: 2 }, { start: 5, end: 6 }], 2)
    expect(fit).toEqual([{ start: 0, end: 2 }, { start: 5, end: 6 }])
  })

  it('splits the longest phrase when there are too few', () => {
    const fit = fitPhrases([{ start: 0, end: 4 }, { start: 5, end: 6 }], 3)
    expect(fit).toEqual([{ start: 0, end: 2 }, { start: 2, end: 4 }, { start: 5, end: 6 }])
  })
})

describe('timeLyrics', () => {
  it('gives each line one sung phrase, in order', () => {
    const lines = timeLyrics('[Verse]\nOne\nTwo\nThree', vocal([[1, 2.5], [4, 5.5], [7, 9]], 10), RATE)
    expect(lines.map((line) => line.text)).toEqual(['One', 'Two', 'Three'])
    expect(lines[0].start).toBeCloseTo(1, 1)
    expect(lines[1].start).toBeCloseTo(4, 1)
    expect(lines[2].start).toBeCloseTo(7, 1)
    expect(lines[2].end).toBeCloseTo(9, 1)
  })

  it('spreads the lines over the song when no singing is found', () => {
    const lines = timeLyrics('A\nB', new Float32Array(RATE * 10), RATE)
    expect(lines).toEqual([{ text: 'A', start: 0, end: 5 }, { text: 'B', start: 5, end: 10 }])
  })
})
