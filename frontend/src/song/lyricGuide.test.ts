import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseDict } from '../lyrics/words'
import { generateSong } from './generate'
import { keyScaleOf, sectionGuide } from './lyricGuide'
import { withSectionLyrics } from './songLyrics'

const dict = parseDict(readFileSync(resolve(process.cwd(), 'public/lyrics/words.txt'), 'utf8'))
const song = generateSong('post-punk', { seed: 9 })
const verse = song.sections.findIndex((section) => section.kind === 'verse')

describe('sung guide for a section', () => {
  it('gives each syllable a note inside its line, in order', () => {
    const written = withSectionLyrics(song, verse, 'cold light on the floor\n\nnobody home anymore')
    const guide = sectionGuide(written, verse, dict)
    expect(guide.lineStarts.map((start) => start.line)).toEqual([0, 2])
    const per = guide.lineStarts[1].beat
    expect(per).toBe(guide.beats / 2)
    const first = guide.notes.filter((note) => note.beat < per)
    expect(first.map((note) => note.word)).toEqual(['cold', 'light', 'on', 'the', 'floor'])
    for (let i = 1; i < guide.notes.length; i++) expect(guide.notes[i].beat).toBeGreaterThan(guide.notes[i - 1].beat)
    expect(guide.notes.every((note) => note.beat + note.beats <= guide.beats + 1e-9)).toBe(true)
    expect(guide.notes.every((note) => note.midi === null || (note.midi >= 36 && note.midi <= 84))).toBe(true)
  })
  it('is empty without lyrics', () => {
    expect(sectionGuide(song, verse, dict).notes).toEqual([])
  })
  it('reads the key as major or minor', () => {
    expect(keyScaleOf({ ...song, scale: 'mixolydian' as typeof song.scale })).toBe('major')
    expect(keyScaleOf({ ...song, scale: 'minor' as typeof song.scale })).toBe('minor')
  })
})
