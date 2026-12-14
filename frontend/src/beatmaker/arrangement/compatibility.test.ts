import { describe, expect, it } from 'vitest'
import { getGenre, variationLibraryFor, type GenreDefinition } from '../genres'
import { scoreArrangement } from './compatibility'
import type { Arrangement } from './types'

function arrangementFor(genre: GenreDefinition, overrides: Partial<Arrangement> = {}): Arrangement {
  const library = variationLibraryFor(genre)
  const progression = library.progressions[0]
  const structure = library.structures[0]
  return {
    id: 'fixture', seed: 1, genreId: genre.id, bpm: genre.bpm.default,
    root: genre.key.root, scale: genre.key.scale,
    progressionId: progression.id, progression: [...progression.degrees],
    structureId: structure.id, sections: structure.sections.map((section) => ({ ...section })),
    compatibility: { score: 0, compatible: false, hardFailures: [], findings: [] },
    ...overrides,
  }
}

describe('arrangement compatibility', () => {
  it('accepts a validated genre arrangement and clamps the score to 0-100', () => {
    const result = scoreArrangement(getGenre('post-punk'), arrangementFor(getGenre('post-punk')))
    expect(result.hardFailures).toEqual([])
    expect(result.score).toBeGreaterThanOrEqual(75)
    expect(result.score).toBeLessThanOrEqual(100)
    expect(result.compatible).toBe(true)
  })

  it('turns missing phrases and invalid progression degrees into hard failures', () => {
    const genre = getGenre('punk')
    const arrangement = arrangementFor(genre, {
      progression: [1, 9],
      sections: [{ ...arrangementFor(genre).sections[0], riff: 'missing-riff' }],
    })
    const result = scoreArrangement(genre, arrangement)
    expect(result.compatible).toBe(false)
    expect(result.hardFailures).toEqual(expect.arrayContaining([
      'Arrangement progression contains degree 9; expected 1-7.',
      'Arrangement references missing riff phrase missing-riff.',
    ]))
  })

  it('penalizes overcrowded bass, riff, and chord attacks', () => {
    const base = getGenre('punk')
    const crowded: GenreDefinition = {
      ...base,
      variations: {
        ...variationLibraryFor(base),
        bass: [{ id: 'all', label: 'All', pattern: 'RRRRRRRRRRRRRRRR' }],
        riffs: [{ id: 'all', label: 'All', pattern: '1111111111111111' }],
        chords: [{ id: 'all', label: 'All', pattern: 'XXXXXXXXXXXXXXXX' }],
        structures: [{ id: 'all', label: 'All', sections: [
          { kind: 'verse', bars: 4, drums: variationLibraryFor(base).drums[0].id, bass: 'all', riff: 'all', chords: 'all' },
          { kind: 'chorus', bars: 4, drums: variationLibraryFor(base).drums[0].id, bass: 'all', riff: 'all', chords: 'all' },
        ] }],
      },
    }
    const result = scoreArrangement(crowded, arrangementFor(crowded))
    expect(result.findings.some((finding) => finding.message.includes('crowded'))).toBe(true)
    expect(result.score).toBeLessThan(75)
  })

  it('rewards stronger kick/bass alignment and stable cadences', () => {
    const genre = getGenre('reggaeton')
    const aligned = scoreArrangement(genre, arrangementFor(genre, { progression: [1, 4, 5, 1] }))
    const unstable = scoreArrangement(genre, arrangementFor(genre, { progression: [1, 4, 5, 7] }))
    expect(aligned.score).toBeGreaterThan(unstable.score)
    expect(aligned.findings.some((finding) => finding.message.includes('lock together'))).toBe(true)
  })

  it('warns when a chorus is thinner than its verse outside a breakdown', () => {
    const base = getGenre('post-punk')
    const library = variationLibraryFor(base)
    const quiet = { id: 'quiet', label: 'Quiet', pattern: '................' }
    const genre: GenreDefinition = {
      ...base,
      variations: {
        ...library,
        riffs: [...library.riffs, quiet],
        chords: [...library.chords, quiet],
        structures: [{ id: 'thin', label: 'Thin chorus', sections: [
          { kind: 'verse', bars: 4, drums: library.drums[0].id, bass: library.bass[0].id, riff: library.riffs[0].id, chords: library.chords[0].id },
          { kind: 'chorus', bars: 4, drums: library.drums[0].id, bass: library.bass[0].id, riff: 'quiet', chords: 'quiet' },
        ] }],
      },
    }
    const result = scoreArrangement(genre, arrangementFor(genre))
    expect(result.findings.some((finding) => finding.message.includes('Chorus density'))).toBe(true)
  })
})
