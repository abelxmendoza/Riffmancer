import { drumAndBass } from './drumAndBass'
import { boomBap, house } from './extras'
import { metal } from './metal'
import { postPunk } from './postPunk'
import { punk } from './punk'
import { reggaeton } from './reggaeton'
import { EXTRA_PATCHES } from './patches'
import type { GenreDefinition, GenreVariationLibrary, SynthPatch } from './types'

export * from './types'
export { DEFAULT_KIT, DEFAULT_PATCH } from './patches'

/**
 * The genre registry. To add a genre, create a file like `postPunk.ts` and add it here.
 * The Beat Maker, synth presets, and tests pick it up automatically.
 */
export const GENRES: GenreDefinition[] = [postPunk, metal, punk, drumAndBass, reggaeton, boomBap, house]

export function getGenre(id: string): GenreDefinition {
  return GENRES.find((genre) => genre.id === id) ?? GENRES[0]
}

/** Converts a legacy one-loop genre into the same phrase-library shape used by generated arrangements. */
export function variationLibraryFor(genre: GenreDefinition): GenreVariationLibrary {
  if (genre.variations) return genre.variations
  const section = (kind: 'intro' | 'verse' | 'chorus' | 'outro', bars: 2 | 4) => ({
    kind, bars, drums: 'default-drums', bass: 'default-bass', riff: 'default-riff', chords: 'default-chords',
  })
  return {
    progressions: [{ id: 'default-progression', label: 'Original progression', degrees: [...genre.progression] }],
    structures: [{
      id: 'default-structure', label: 'Original song',
      sections: [section('intro', 2), section('verse', 4), section('chorus', 4), section('outro', 2)],
    }],
    drums: [{ id: 'default-drums', label: 'Original beat', pattern: genre.drums.main }],
    bass: [{ id: 'default-bass', label: 'Original bass', pattern: genre.bass }],
    riffs: [{ id: 'default-riff', label: 'No backing riff', pattern: '................' }],
    chords: [{ id: 'default-chords', label: 'Original chords', pattern: genre.chords }],
  }
}

/** Every synth sound available in the synth panel: each genre's lead, chord, and bass sounds plus extras. */
export function allPatches(): SynthPatch[] {
  const seen = new Set<string>()
  const list: SynthPatch[] = []
  for (const candidate of [...GENRES.flatMap((genre) => [genre.sounds.lead, genre.sounds.chords, genre.sounds.bass]), ...EXTRA_PATCHES]) {
    if (seen.has(candidate.name)) continue
    seen.add(candidate.name)
    list.push(candidate)
  }
  return list
}
