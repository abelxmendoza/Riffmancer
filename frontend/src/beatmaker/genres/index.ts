import { darksynth } from './darksynth'
import { darkwave } from './darkwave'
import { drumAndBass } from './drumAndBass'
import { ebm } from './ebm'
import { boomBap, house } from './extras'
import { metal } from './metal'
import { thrashMetal } from './thrash'
import { deathMetal } from './death'
import { blackMetal } from './black'
import { doomMetal } from './doom'
import { metalcore } from './metalcore'
import { djent } from './djent'
import { nuMetal } from './nuMetal'
import { grooveMetal } from './groove'
import { heavyMetal } from './heavy'
import { powerMetal } from './power'
import { norteno } from './norteno'
import { phonk } from './phonk'
import { postPunk } from './postPunk'
import { shoegaze } from './shoegaze'
import { punk } from './punk'
import { reggaeton } from './reggaeton'
import { acoustic, rock, ROCK_KIND_LIST } from './rock'
import { MORE_METAL_KINDS } from './metalMore'
import { EXTRA_PATCHES } from './patches'
import type { GenreDefinition, GenreVariationLibrary, SynthPatch } from './types'

export * from './types'
export { DEFAULT_KIT, DEFAULT_PATCH } from './patches'

/**
 * The genre registry. To add a genre, create a file like `postPunk.ts` and add it here.
 * The Beat Maker, synth presets, and tests pick it up automatically.
 */
export const GENRES: GenreDefinition[] = [postPunk, metal, rock, punk, drumAndBass, reggaeton, darkwave, ebm, darksynth, phonk, norteno, shoegaze, boomBap, house,
  thrashMetal, deathMetal, blackMetal, doomMetal, metalcore, djent, nuMetal, grooveMetal, heavyMetal, powerMetal, ...MORE_METAL_KINDS, ...ROCK_KIND_LIST, acoustic]

/** The metal kinds, in Next-button rotation order. Plain 'metal' is the family card. */
export const METAL_KINDS: GenreDefinition[] = [thrashMetal, deathMetal, blackMetal, doomMetal, metalcore, djent, nuMetal, grooveMetal, heavyMetal, powerMetal, ...MORE_METAL_KINDS]

/** The rock kinds, in Next-button rotation order. Plain 'rock' is the family card. */
export const ROCK_KINDS: GenreDefinition[] = ROCK_KIND_LIST

export function isMetalGenre(id: string): boolean {
  return id === 'metal' || METAL_KINDS.some((genre) => genre.id === id)
}

export function isRockGenre(id: string): boolean {
  return id === 'rock' || ROCK_KINDS.some((genre) => genre.id === id)
}

/** Genres whose songs are written riffs on recorded guitars (song/metalRiffs.ts): metal and rock. */
export function isRiffGenre(id: string): boolean {
  return isMetalGenre(id) || isRockGenre(id)
}

/** The kinds of the family a genre belongs to (for Next and the kind pickers), or empty. */
export function kindsOf(id: string): GenreDefinition[] {
  return isMetalGenre(id) ? METAL_KINDS : isRockGenre(id) ? ROCK_KINDS : []
}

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
