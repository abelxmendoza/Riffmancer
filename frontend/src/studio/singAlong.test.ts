import { describe, expect, it } from 'vitest'
import { alignLinesToNotes, wordsOnNotes } from './singAlong'
import type { VoiceNote } from './voiceNotes'

/** A singer: each syllable a note, lines separated by breaths, at an uneven pace. */
function sing(lines: number[][], starts: number[], step = 0.3): VoiceNote[] {
  return lines.flatMap((words, line) => {
    const count = words.reduce((sum, n) => sum + n, 0)
    return Array.from({ length: count }, (_, i) => [starts[line] + i * step, starts[line] + i * step + step * 0.8, 60 + (i % 5)] as VoiceNote)
  })
}

describe('alignLinesToNotes', () => {
  const lines = [
    { text: 'I built machines to understand', words: [1, 1, 2, 1, 3] },
    { text: 'the things I could not hold', words: [1, 1, 1, 1, 1, 1] },
    { text: 'in my hands', words: [1, 1, 1] },
    { text: 'and now they talk back to me', words: [1, 1, 1, 1, 1, 1, 1] },
  ]

  it('starts each line where the singer does, not where an even spread would put it', () => {
    const starts = [4, 9.5, 13, 21]
    const result = alignLinesToNotes(lines, sing(lines.map((line) => line.words), starts))!
    expect(result.times).toEqual(starts)
  })

  it('starts each word on the note of its first syllable', () => {
    const result = alignLinesToNotes(lines, sing(lines.map((line) => line.words), [4, 9.5, 13, 21]))!
    // "I built machines to understand": syllables 1,1,2,1,3, so words start on notes 0,1,2,4,5.
    expect(result.words[0].at).toEqual([0, 0.3, 0.6, 1.2, 1.5])
    expect(result.words[0].text).toBe(lines[0].text)
  })

  it('skips an ad-lib between lines', () => {
    const starts = [4, 9.5, 13, 21]
    const notes = sing(lines.map((line) => line.words), starts)
    notes.push([17, 17.6, 67], [17.8, 18.3, 65])
    notes.sort((a, b) => a[0] - b[0])
    expect(alignLinesToNotes(lines, notes)!.times).toEqual(starts)
  })

  it('still finds the lines when some syllables run together into one note', () => {
    const starts = [4, 9.5, 13, 21]
    const notes = sing(lines.map((line) => line.words), starts).filter((note, index) => index % 4 !== 3)
    expect(alignLinesToNotes(lines, notes)!.times).toEqual(starts)
  })

  it('gives up when there are fewer notes than lines', () => {
    expect(alignLinesToNotes(lines, [[1, 2, 60]])).toBeUndefined()
  })
})

describe('wordsOnNotes', () => {
  it('keeps the given line starts and puts each word on its first syllable', () => {
    const notes: VoiceNote[] = [[10, 10.3, 60], [10.4, 10.7, 62], [11, 11.6, 64], [20, 20.4, 60], [20.5, 21, 59]]
    const words = wordsOnNotes([{ text: 'hello there', words: [2, 1] }, { text: 'go now', words: [1, 1] }], [10, 20], notes)
    expect(words).toEqual([{ text: 'hello there', at: [0, 1] }, { text: 'go now', at: [0, 0.5] }])
  })
  it('leaves a line with no notes to be spread by length', () => {
    expect(wordsOnNotes([{ text: 'quiet', words: [2] }], [5], [[20, 21, 60]])).toEqual([{ text: '', at: [] }])
  })
})
