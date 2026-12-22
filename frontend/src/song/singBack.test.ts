import { describe, expect, it } from 'vitest'
import type { GuideNote } from '../lyrics/guide'
import { singBack } from './singBack'

const note = (word: string, beat: number, syllable = 0): GuideNote => ({ word, syllable, midi: 60, beat, beats: 0.5 })
const bpm = 120 // a beat is 0.5 s
const heardAt = (beats: number[], offset = 0) => beats.map((beat) => ({ time: offset + beat * 0.5, strength: 1, stressed: false }))

describe('sing it back', () => {
  const notes = [note('walk', 0), note('ing', 0.5, 1), note('home', 1), note('a', 2), note('lone', 2.5, 1), note('to', 4), note('night', 4.5)]
  const lineStarts = [{ line: 0, beat: 0 }, { line: 1, beat: 4 }]

  it('marks words that land on the guide', () => {
    const result = singBack({ notes, lineStarts, heard: heardAt([0, 0.5, 1, 2, 2.5, 4, 4.5], 0.3), bpm, offset: 0.3 })
    expect(result.landed).toBe(1)
    expect(result.lines.map((line) => line.words.map((word) => word.word))).toEqual([['walk', 'home', 'a'], ['to', 'night']])
    expect(result.summary).toMatch(/Tight/)
  })

  it('calls out late and missing words', () => {
    const result = singBack({ notes, lineStarts, heard: heardAt([0, 0.5, 1.45, 2.4, 2.9]), bpm, offset: 0 })
    const words = result.lines.flatMap((line) => line.words)
    expect(words.find((word) => word.word === 'home')?.status).toBe('late')
    expect(words.find((word) => word.word === 'night')?.status).toBe('missing')
    expect(result.landed).toBeLessThan(1)
  })

  it('needs lyrics to judge', () => {
    expect(singBack({ notes: [], lineStarts: [], heard: [], bpm, offset: 0 }).summary).toMatch(/Write some lyrics/)
  })
})
