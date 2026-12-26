import { darksynth } from './darksynth.js'
import { darkwave } from './darkwave.js'
import { drumAndBass } from './drumAndBass.js'
import { ebm } from './ebm.js'
import { boomBap, house } from './extras.js'
import { metal } from './metal.js'
import { thrashMetal } from './thrash.js'
import { deathMetal } from './death.js'
import { blackMetal } from './black.js'
import { doomMetal } from './doom.js'
import { metalcore } from './metalcore.js'
import { djent } from './djent.js'
import { nuMetal } from './nuMetal.js'
import { grooveMetal } from './groove.js'
import { heavyMetal } from './heavy.js'
import { powerMetal } from './power.js'
import { norteno } from './norteno.js'
import { phonk } from './phonk.js'
import { postPunk } from './postPunk.js'
import { shoegaze } from './shoegaze.js'
import { punk } from './punk.js'
import { reggaeton } from './reggaeton.js'
import { acoustic, rock, ROCK_KIND_LIST } from './rock.js'
import { MORE_METAL_KINDS } from './metalMore.js'
import { EXTRA_PATCHES } from './patches.js'
import type { GenreDefinition, GenreVariationLibrary, SynthPatch } from './types.js'

export * from './types.js'
export { DEFAULT_KIT, DEFAULT_PATCH } from './patches.js'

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
