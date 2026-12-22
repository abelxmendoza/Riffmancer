import { describe, expect, it } from 'vitest'
import type { GenreDefinition, GenreVariationLibrary } from '../genres'
import { validateVariationLibrary } from './validation'

const phraseLibrary: GenreVariationLibrary = {
  progressions: [{ id: 'dark-turn', label: 'Dark turn', degrees: [1, 6, 3, 7] }],
  structures: [{
    id: 'short-song',
    label: 'Short song',
    sections: [
      { kind: 'intro', bars: 2, drums: 'drive', bass: 'pulse', riff: 'hook', chords: 'stabs' },
      { kind: 'verse', bars: 4, drums: 'drive', bass: 'pulse', riff: 'hook', chords: 'stabs' },
      { kind: 'chorus', bars: 4, drums: 'drive', bass: 'pulse', riff: 'hook', chords: 'stabs' },
      { kind: 'outro', bars: 2, drums: 'drive', bass: 'pulse', riff: 'hook', chords: 'stabs' },
    ],
  }],
  drums: [{ id: 'drive', label: 'Driving beat', pattern: { kick: 'X.......X.......', snare: '....X.......X...' } }],
  bass: [{ id: 'pulse', label: 'Root pulse', pattern: 'R...R...R...R...' }],
  riffs: [{ id: 'hook', label: 'Scale hook', pattern: '1---3---5---8---' }],
  chords: [{ id: 'stabs', label: 'Chord stabs', pattern: 'X-------x-------' }],
}

const genre = (variations: GenreVariationLibrary): GenreDefinition => ({
  id: 'fixture', name: 'Fixture', tagline: 'Test genre', primary: false,
  bpm: { min: 100, max: 140, default: 120 }, swing: 0,
  key: { root: 4, scale: 'minor' }, progression: [1, 6, 3, 7], voicing: 'triad',
  drums: { main: variations.drums[0].pattern, alt: variations.drums[0].pattern, fill: variations.drums[0].pattern },
  bass: variations.bass[0].pattern, chords: variations.chords[0].pattern,
  sounds: {} as GenreDefinition['sounds'], tips: ['Test'], variations,
})

describe('variation library validation', () => {
  it('accepts a structurally complete rich library', () => {
    expect(validateVariationLibrary(genre(phraseLibrary))).toEqual([])
  })

  it('reports malformed patterns and out-of-range progression degrees', () => {
    const invalid: GenreVariationLibrary = {
      ...phraseLibrary,
      progressions: [{ id: 'bad', label: 'Bad', degrees: [1, 8] }],
      bass: [{ id: 'pulse', label: 'Root pulse', pattern: 'R...' }],
      riffs: [{ id: 'hook', label: 'Scale hook', pattern: '1---Q---5---8---' }],
    }
    expect(validateVariationLibrary(genre(invalid))).toEqual(expect.arrayContaining([
      'Progression bad contains degree 8; expected 1-7.',
      'Bass phrase pulse must contain exactly 16 steps.',
      'Riff phrase hook contains unsupported symbols.',
    ]))
  })

  it('reports section references to missing phrases', () => {
    const invalid: GenreVariationLibrary = {
      ...phraseLibrary,
      structures: [{
        ...phraseLibrary.structures[0],
        sections: [{ kind: 'verse', bars: 4, drums: 'missing', bass: 'pulse', riff: 'hook', chords: 'stabs' }],
      }],
    }
    expect(validateVariationLibrary(genre(invalid))).toContain('Structure short-song references missing drums phrase missing.')
  })
})
