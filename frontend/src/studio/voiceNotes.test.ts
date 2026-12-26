import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { sampleWords, type SampleSong } from '../sample/sample'
import { readTimedLyrics } from './lyrics'
import { lineFill, placeWords, type VoiceNote } from './voiceNotes'

const lines = [{ text: 'one two' }, { text: 'three' }]
const notes: VoiceNote[] = [[1, 2, 60], [2, 3, 62], [8, 9, 60]]

it('lights a line up while it is sung, not while the band plays on', () => {
  const words = placeWords(lines, [1, 8], notes, 10)
  expect(lineFill(words, 0, notes, 1, 8)).toBe(0)
  expect(lineFill(words, 0, notes, 2, 8)).toBeCloseTo(0.5, 1)
  expect(lineFill(words, 0, notes, 3, 8)).toBe(1)
  expect(lineFill(words, 5, notes, 3, 8)).toBeUndefined()
})

it('puts the sample song’s words exactly where they are sung', () => {
  const sample = JSON.parse(readFileSync('public/sample/song.json', 'utf8')) as SampleSong
  const known = sampleWords(sample), times = readTimedLyrics(sample.lyrics)!.times as number[]
  for (const line of known) expect(line.at.length, line.text).toBe(line.text.split(' ').length)
  const placed = placeWords(sample.band.sung.lines, times, [], 148, known)
  expect(placed.every((word, i) => Number.isFinite(word.at) && (!i || word.at > placed[i - 1].at))).toBe(true)
  // Change a line's words and its old times no longer count.
  expect(placeWords([{ text: 'something else' }], times, [], 148, known)[1].at).not.toBe(placed[1].at)
})
