import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseDict } from '../lyrics/words'
import { generateSong } from '../song/generate'
import { withSectionLyrics } from '../song/songLyrics'
import { sectionStarts } from '../song/spec'
import { buildVocalChart, judge, linesAround, noteAt, pitchDistance, scoreWord, VocalScore, type ChartNote } from './vocalChart'

const dict = parseDict(readFileSync(resolve(process.cwd(), 'public/lyrics/words.txt'), 'utf8'))
const base = generateSong('post-punk', { seed: 9 })
const verse = base.sections.findIndex((section) => section.kind === 'verse')
const chorus = base.sections.findIndex((section) => section.kind === 'chorus')
const song = withSectionLyrics(withSectionLyrics(base, verse, 'cold light on the floor\nnobody home anymore'), chorus, 'burn it down')

describe('vocal chart', () => {
  const chart = buildVocalChart(song, dict)
  const starts = sectionStarts(song)

  it('places every syllable at its section in song time, in order', () => {
    expect(chart.lines.map((line) => line.text)).toEqual(['cold light on the floor', 'nobody home anymore', 'burn it down'])
    expect(chart.lines[0].beat).toBe(starts[verse] * 4)
    expect(chart.lines[2].beat).toBe(starts[chorus] * 4)
    for (let i = 1; i < chart.notes.length; i++) expect(chart.notes[i].beat).toBeGreaterThan(chart.notes[i - 1].beat)
    expect(chart.notes.filter((note) => note.line === 0).map((note) => note.word)).toEqual(['cold', 'light', 'on', 'the', 'floor'])
    expect(chart.notes.filter((note) => note.line === 2).map((note) => note.word)).toEqual(['burn', 'it', 'down'])
  })

  it('keeps notes inside their line and the lane around the notes', () => {
    for (const note of chart.notes) {
      const line = chart.lines[note.line]
      expect(note.beat).toBeGreaterThanOrEqual(line.beat)
      expect(note.beat).toBeLessThan(line.end)
      if (note.midi !== null) {
        expect(note.midi).toBeGreaterThan(chart.low)
        expect(note.midi).toBeLessThan(chart.high)
      }
    }
    expect(chart.high - chart.low).toBeGreaterThanOrEqual(12)
    expect(chart.beats).toBeGreaterThan(chart.lines[2].end - 1)
  })

  it('finds the note and lines under the now-line', () => {
    const first = chart.notes[0]
    expect(noteAt(chart, first.beat + first.beats / 2)).toBe(first)
    expect(linesAround(chart, 0).now?.text).toBe('cold light on the floor')
    expect(linesAround(chart, chart.lines[1].beat + 0.1)).toEqual({ now: chart.lines[1], next: chart.lines[2] })
    expect(linesAround(chart, chart.beats + 4)).toEqual({})
  })

  it('is empty for a song with no words', () => {
    const empty = buildVocalChart(base, dict)
    expect(empty.notes).toEqual([])
    expect(empty.lines).toEqual([])
  })
})

describe('singing score', () => {
  const note: ChartNote = { beat: 0, beats: 1, midi: 60, word: 'go', syllable: 0, line: 0 }

  it('ignores octaves and judges by semitones', () => {
    expect(pitchDistance(60, 72)).toBe(0)
    expect(pitchDistance(60, 47)).toBe(1)
    expect(pitchDistance(60, 66)).toBe(6)
    expect(judge(note, 48.4)).toBe('hit')
    expect(judge(note, 62)).toBe('close')
    expect(judge(note, 64)).toBe('miss')
    expect(judge(note, undefined)).toBe('miss')
    expect(judge(undefined, 60)).toBe('rest')
    expect(judge({ ...note, midi: null }, 40)).toBe('hit')
  })

  it('counts time on pitch, half for close, and skips rests and long gaps', () => {
    const score = new VocalScore()
    score.add('hit', 0.1)
    score.add('close', 0.1)
    score.add('miss', 0.2)
    score.add('rest', 3)
    score.add('hit', 2)
    expect(score.percent).toBe(38)
    expect(scoreWord(score.percent)).toBe('Getting there')
    score.reset()
    expect(score.percent).toBe(0)
    expect(scoreWord(95)).toBe('Legendary')
  })
})
