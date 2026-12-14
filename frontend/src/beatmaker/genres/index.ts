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
import { EXTRA_PATCHES } from './patches'
import type { GenreDefinition, SynthPatch } from './types'

export * from './types'
export { DEFAULT_KIT, DEFAULT_PATCH } from './patches'

/**
 * The genre registry. To add a genre, create a file like `postPunk.ts` and add it here.
 * The Beat Maker, synth presets, and tests pick it up automatically.
 */
export const GENRES: GenreDefinition[] = [postPunk, metal, punk, drumAndBass, reggaeton, darkwave, ebm, darksynth, phonk, norteno, shoegaze, boomBap, house,
  thrashMetal, deathMetal, blackMetal, doomMetal, metalcore, djent, nuMetal, grooveMetal, heavyMetal, powerMetal]

/** The ten metal kinds, in Next-button rotation order. Plain 'metal' is the family card. */
export const METAL_KINDS: GenreDefinition[] = [thrashMetal, deathMetal, blackMetal, doomMetal, metalcore, djent, nuMetal, grooveMetal, heavyMetal, powerMetal]

export function isMetalGenre(id: string): boolean {
  return id === 'metal' || METAL_KINDS.some((genre) => genre.id === id)
}

export function getGenre(id: string): GenreDefinition {
  return GENRES.find((genre) => genre.id === id) ?? GENRES[0]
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
