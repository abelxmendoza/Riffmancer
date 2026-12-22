import { beforeEach, describe, expect, it } from 'vitest'
import { DRUM_VOICES, GENRES, allPatches, variationLibraryFor } from '.'
import { validateVariationLibrary } from '../arrangement/validation'

const DRUM_CHARS = /^[Xxo.]{16}$/
const BASS_CHARS = /^[Rr3578.-]{16}$/
const CHORD_CHARS = /^[Xxm.-]{16}$/

describe('genre registry', () => {
  it('has the five main genres', () => {
    const primary = GENRES.filter((genre) => genre.primary).map((genre) => genre.id)
    expect(primary).toEqual(expect.arrayContaining(['post-punk', 'metal', 'punk', 'drum-and-bass', 'reggaeton', 'darkwave', 'ebm', 'darksynth']))
  })

  it('uses unique ids', () => {
    expect(new Set(GENRES.map((genre) => genre.id)).size).toBe(GENRES.length)
  })

  it.each(GENRES.map((genre) => [genre.name, genre] as const))('%s is a valid genre', (_name, genre) => {
    expect(genre.bpm.min).toBeLessThanOrEqual(genre.bpm.default)
    expect(genre.bpm.default).toBeLessThanOrEqual(genre.bpm.max)
    expect(genre.key.root).toBeGreaterThanOrEqual(0)
    expect(genre.key.root).toBeLessThan(12)
    expect(genre.progression.length).toBeGreaterThan(0)
    for (const degree of genre.progression) expect(degree >= 1 && degree <= 7).toBe(true)
    for (const pattern of [genre.drums.main, genre.drums.alt, genre.drums.fill]) {
      for (const [voice, line] of Object.entries(pattern)) {
        expect(DRUM_VOICES).toContain(voice)
        expect(line).toMatch(DRUM_CHARS)
      }
    }
    expect(genre.bass).toMatch(BASS_CHARS)
    expect(genre.chords).toMatch(CHORD_CHARS)
    expect(genre.drums.main.kick).toBeDefined()
    expect(genre.tips.length).toBeGreaterThan(0)
  })

  it('exposes every genre sound as a synth preset without duplicates', () => {
    const names = allPatches().map((patch) => patch.name)
    expect(new Set(names).size).toBe(names.length)
    for (const genre of GENRES) expect(names).toContain(genre.sounds.lead.name)
  })

  it('normalizes every legacy genre into a structurally valid variation library', () => {
    for (const genre of GENRES) {
      const normalized = { ...genre, variations: variationLibraryFor(genre) }
      expect(validateVariationLibrary(normalized), genre.name).toEqual([])
      if (!genre.variations) {
        expect(normalized.variations.progressions).toHaveLength(1)
        expect(normalized.variations.structures).toHaveLength(1)
      }
    }
  })

  // Curated variation libraries and riff patches came from the arrangement work, which covered the
  // original six primary genres; newer genres fall back to variationLibraryFor's single-choice library.
  const CURATED = ['post-punk', 'metal', 'punk', 'drum-and-bass', 'reggaeton']
  it('gives the curated genres multiple validated song and part choices', () => {
    for (const genre of GENRES.filter((candidate) => CURATED.includes(candidate.id))) {
      expect(genre.variations, `${genre.name} variations`).toBeDefined()
      const library = variationLibraryFor(genre)
      expect(validateVariationLibrary({ ...genre, variations: library }), genre.name).toEqual([])
      expect(library.progressions.length, `${genre.name} progressions`).toBeGreaterThanOrEqual(2)
      expect(library.structures.length, `${genre.name} structures`).toBeGreaterThanOrEqual(2)
      for (const phrases of [library.drums, library.bass, library.riffs, library.chords]) {
        expect(phrases.length, genre.name).toBeGreaterThanOrEqual(2)
        expect(new Set(phrases.map((phrase) => phrase.id)).size).toBe(phrases.length)
      }
      for (const structure of library.structures) {
        expect(structure.sections.some((section) => section.kind === 'verse')).toBe(true)
        expect(structure.sections.some((section) => section.kind === 'chorus')).toBe(true)
      }
    }
  })

  it('ships a distinct riff patch and avoids harsh stacked default effects', () => {
    for (const genre of GENRES.filter((candidate) => CURATED.includes(candidate.id))) {
      expect(genre.sounds.riff, `${genre.name} riff patch`).toBeDefined()
      const patches = [genre.sounds.bass, genre.sounds.chords, genre.sounds.lead, genre.sounds.riff!]
      for (const sound of patches) {
        if (genre.id !== 'metal') expect(sound.drive, `${genre.name} ${sound.name} drive`).toBeLessThanOrEqual(0.7)
        if (sound.drive > 0.5) expect(sound.delay > 0.4 && sound.reverb > 0.4, sound.name).toBe(false)
      }
    }
  })
})
