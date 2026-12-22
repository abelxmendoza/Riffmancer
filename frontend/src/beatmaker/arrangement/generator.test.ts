import { describe, expect, it } from 'vitest'
import { getGenre, variationLibraryFor, type GenreDefinition } from '../genres'
import { generatePart, generateSong } from './generator'

describe('compatible arrangement generation', () => {
  it('returns the same complete arrangement for the same seed', () => {
    const first = generateSong(getGenre('post-punk'), 42)
    const second = generateSong(getGenre('post-punk'), 42)
    expect(first).toEqual(second)
    expect(first.ok).toBe(true)
  })

  it('produces distinct song ids, valid tempos, and valid section lengths', () => {
    const genre = getGenre('metal')
    const first = generateSong(genre, 10)
    const second = generateSong(genre, 11)
    if (!first.ok || !second.ok) throw new Error('Expected compatible songs')
    expect(second.arrangement.id).not.toBe(first.arrangement.id)
    expect(first.arrangement.bpm).toBeGreaterThanOrEqual(genre.bpm.min)
    expect(first.arrangement.bpm).toBeLessThanOrEqual(genre.bpm.max)
    for (const section of first.arrangement.sections) {
      expect(section.bars).toBe(section.kind === 'intro' || section.kind === 'outro' ? 2 : 4)
    }
  })

  it('skips recently used arrangement ids', () => {
    const genre = getGenre('punk')
    const first = generateSong(genre, 7)
    if (!first.ok) throw new Error(first.reason)
    const next = generateSong(genre, 7, [first.arrangement.id])
    expect(next.ok).toBe(true)
    if (next.ok) expect(next.arrangement.id).not.toBe(first.arrangement.id)
  })

  it('changes only the requested instrument phrases', () => {
    const genre = getGenre('reggaeton')
    const initial = generateSong(genre, 3)
    if (!initial.ok) throw new Error(initial.reason)
    const next = generatePart(genre, initial.arrangement, 'bass', 4)
    if (!next.ok) throw new Error(next.reason)
    expect(next.arrangement.bpm).toBe(initial.arrangement.bpm)
    expect(next.arrangement.root).toBe(initial.arrangement.root)
    expect(next.arrangement.scale).toBe(initial.arrangement.scale)
    expect(next.arrangement.progression).toEqual(initial.arrangement.progression)
    expect(next.arrangement.structureId).toBe(initial.arrangement.structureId)
    expect(next.arrangement.sections.map((section) => section.bass)).not.toEqual(initial.arrangement.sections.map((section) => section.bass))
    expect(next.arrangement.sections.map(({ bass: _bass, ...section }) => section)).toEqual(initial.arrangement.sections.map(({ bass: _bass, ...section }) => section))
  })

  it('preserves the current arrangement when no candidate can pass compatibility', () => {
    const base = getGenre('post-punk')
    const initial = generateSong(base, 1)
    if (!initial.ok) throw new Error(initial.reason)
    const before = structuredClone(initial.arrangement)
    const impossible: GenreDefinition = {
      ...base,
      variations: {
        ...variationLibraryFor(base),
        riffs: [{ id: 'broken', label: 'Broken', pattern: 'Q...............' }],
        structures: [{ id: 'broken', label: 'Broken', sections: [
          { kind: 'verse', bars: 4, drums: variationLibraryFor(base).drums[0].id, bass: variationLibraryFor(base).bass[0].id, riff: 'broken', chords: variationLibraryFor(base).chords[0].id },
          { kind: 'chorus', bars: 4, drums: variationLibraryFor(base).drums[0].id, bass: variationLibraryFor(base).bass[0].id, riff: 'broken', chords: variationLibraryFor(base).chords[0].id },
        ] }],
      },
    }
    expect(generatePart(impossible, initial.arrangement, 'riff', 2)).toEqual({ ok: false, reason: 'No compatible alternative found' })
    expect(initial.arrangement).toEqual(before)
  })
})
