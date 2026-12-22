import { describe, expect, it } from 'vitest'
import { inScale } from '../beatmaker/theory'
import {
  applyLyricsToPhrase,
  generateVocalGuidePhrase,
  REGISTER_RANGES,
  shiftGuideNote,
} from './vocalGuide'

describe('vocalGuide pure melody generator', () => {
  it('generates in-key singable vocal phrases inside the chosen vocal register', () => {
    const phrase = generateVocalGuidePhrase({
      root: 9, // A
      scale: 'minor',
      register: 'baritone',
      style: 'post-punk',
      seed: 0,
      lyricText: 'midnight static in the dark hall now',
    })

    const range = REGISTER_RANGES.baritone
    expect(phrase.notes.length).toBeGreaterThanOrEqual(6)
    for (const note of phrase.notes) {
      expect(note.midi).toBeGreaterThanOrEqual(range.minMidi)
      expect(note.midi).toBeLessThanOrEqual(range.maxMidi)
      expect(inScale(note.midi, 9, 'minor')).toBe(true)
    }
    expect(phrase.notes[0].lyric).toBe('midnight')
    expect(phrase.notes[1].lyric).toBe('static')
  })

  it('produces distinct variations across seeds and allows editing individual note pitches', () => {
    const first = generateVocalGuidePhrase({ root: 4, scale: 'minor', register: 'tenor', style: 'hook', seed: 0 })
    const second = generateVocalGuidePhrase({ root: 4, scale: 'minor', register: 'tenor', style: 'hook', seed: 1 })
    expect(second.notes.map((n) => n.midi)).not.toEqual(first.notes.map((n) => n.midi))

    const originalMidi = first.notes[0].midi
    const edited = shiftGuideNote(first, first.notes[0].id, 2)
    expect(edited.notes[0].midi).toBe(originalMidi + 2)

    const withLyrics = applyLyricsToPhrase(edited, 'rise up tonight')
    expect(withLyrics.notes[0].lyric).toBe('rise')
    expect(withLyrics.notes[1].lyric).toBe('up')
  })
})
