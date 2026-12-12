import { getGenre, GENRES } from '../beatmaker/genres'
import { NOTE_NAMES } from '../beatmaker/theory'
import type { SongEdit, SoundDescriptions } from './edit'
import type { SongFeatures } from './listen'
import { paletteFor } from './palettes'
import { pick, type Random } from './random'
import type { SoundPart } from './sound'

/**
 * Turns what Fret heard in a song into a brand-new one in the same spirit: the closest genre
 * engine, a tempo and key like it, and a band whose sound matches (dirty or clean, dark or
 * bright, heavy low end or not). The parts themselves are always freshly written.
 */

export interface Heard {
  dirty: boolean
  clean: boolean
  heavyLow: boolean
  busy: boolean
  dark: boolean
  bright: boolean
  squashed: boolean
}

export function describeHearing(features: SongFeatures): Heard {
  return {
    dirty: features.grit >= 0.22,
    clean: features.grit < 0.1,
    heavyLow: features.lowEnd >= 0.6,
    busy: features.busyness >= 7,
    dark: features.brightness < 160,
    bright: features.brightness > 380,
    squashed: features.loudness > -13 && features.dynamics < 5,
  }
}

/** How well each genre fits, best first, with the tempo it would use. */
export function rankGenres(features: SongFeatures): { genreId: string; score: number; bpm: number }[] {
  const heard = describeHearing(features)
  const candidates = [features.bpm, features.bpm * 2, features.bpm / 2]
  return GENRES.map((genre) => {
    // Tempo: the measured one fits best, but half or double time count too (a tempo
    // estimate can land on either).
    let tempoFit = 0
    let bpm = genre.bpm.default
    candidates.forEach((candidate, index) => {
      const outside = candidate < genre.bpm.min ? genre.bpm.min - candidate : candidate > genre.bpm.max ? candidate - genre.bpm.max : 0
      const fit = Math.exp(-outside / 12) * (index === 0 ? 1 : 0.85)
      if (fit > tempoFit) { tempoFit = fit; bpm = Math.max(genre.bpm.min, Math.min(genre.bpm.max, Math.round(candidate))) }
    })
    let sound = 0
    const add = (when: boolean, amount: number) => { if (when) sound += amount }
    switch (genre.id) {
      case 'metal': add(heard.dirty, 1.5); add(heard.bright, 0.3); add(heard.clean, -1.5); break
      case 'punk': add(heard.dirty, 1.2); add(heard.busy, 0.2); add(heard.clean, -1); break
      case 'post-punk': add(!heard.dirty && !heard.clean, 0.8); add(heard.dirty, 0.3); add(heard.heavyLow, -0.3); break
      case 'drum-and-bass': add(heard.heavyLow, 0.6); add(heard.busy, 0.8); add(heard.clean, 0.3); add(heard.dirty, -0.5); break
      case 'reggaeton': add(heard.heavyLow, 0.8); add(heard.clean, 0.6); add(!heard.busy, 0.3); add(heard.dirty, -1); break
      case 'house': add(heard.clean, 0.4); add(heard.heavyLow, 0.4); add(heard.dirty, -0.8); break
      case 'boom-bap': add(heard.clean, 0.3); add(!heard.busy, 0.4); add(heard.dirty, -0.8); break
    }
    // A small nudge toward the genres this player makes most.
    return { genreId: genre.id, score: 2 * tempoFit + sound + (genre.primary ? 0.2 : 0), bpm }
  }).sort((a, b) => b.score - a.score)
}

const WORDS: Record<keyof Heard, RegExp> = {
  dirty: /distort|fuzz|palm|guitar solo|overdriv/,
  clean: /clean|piano|pad|nylon|acoustic|bells|marimba|vibraphone|flute|strings|upright|fretless/,
  heavyLow: /808|sub|reese|wobble/,
  busy: /breakbeat|punchy/,
  dark: /dark/,
  bright: /bright/,
  squashed: /punchy|dry/,
}

/** The palette choice for a part that best matches what was heard (ties broken at random). */
export function matchSound(genreId: string, part: SoundPart, heard: Heard, random: Random): string {
  const options = paletteFor(genreId)[part]
  const score = (option: string) => {
    let total = 0
    for (const trait of Object.keys(WORDS) as (keyof Heard)[]) if (heard[trait] && WORDS[trait].test(option)) total += trait === 'dirty' || trait === 'clean' || trait === 'heavyLow' ? 2 : 1
    if (heard.clean && WORDS.dirty.test(option)) total -= 2
    if (heard.dirty && /clean|nylon|acoustic|piano/.test(option)) total -= 2
    if (part === 'drums') {
      if (heard.clean && heard.heavyLow && /machine|808|breakbeat/.test(option)) total += 1
      if (heard.dirty && /live/.test(option)) total += 1
    }
    return total
  }
  const best = Math.max(...options.map(score))
  let choice = pick(random, options.filter((option) => score(option) === best))
  // Carry the overall colour into the melodic parts.
  if (part !== 'drums' && part !== 'bass') {
    if (heard.dark && !/dark/.test(choice)) choice = `${choice}, dark`
    else if (heard.bright && !/bright/.test(choice)) choice = `${choice}, bright`
  }
  return choice
}

export interface LikeResult {
  edit: Extract<SongEdit, { type: 'new_song' }>
  genreId: string
  /** What Fret heard, in plain words ("about 160 BPM", "A minor", "dirty and distorted"). */
  heard: string[]
}

/** A new_song edit in the spirit of the song that was heard. `genre` overrides the guess. */
export function songLike(features: SongFeatures, random: Random, genre?: string): LikeResult {
  const ranked = rankGenres(features)
  const chosen = (genre && ranked.find((entry) => entry.genreId === genre)) || ranked[0]
  const heard = describeHearing(features)
  const sounds: SoundDescriptions = {}
  for (const part of ['bass', 'chords', 'lead', 'drums'] as SoundPart[]) sounds[part] = matchSound(chosen.genreId, part, heard, random)

  const hedge = (confidence: string) => (confidence === 'low' ? 'maybe ' : confidence === 'medium' ? 'about ' : '')
  const words = [
    `${hedge(features.bpmConfidence) || 'about '}${Math.round(features.bpm)} BPM`,
    `${features.keyConfidence === 'low' ? 'maybe ' : ''}${NOTE_NAMES[features.root]} ${features.scale}`,
    heard.dirty ? 'dirty and distorted' : heard.clean ? 'clean' : 'a little gritty',
    heard.heavyLow ? 'heavy low end' : '',
    heard.busy ? 'busy drums' : '',
    heard.dark ? 'dark' : heard.bright ? 'bright' : '',
    heard.squashed ? 'loud and squashed' : '',
  ].filter(Boolean)

  return {
    genreId: chosen.genreId,
    heard: words,
    edit: { type: 'new_song', genre: chosen.genreId, bpm: chosen.bpm, root: features.root, scale: features.scale, sounds },
  }
}

export function genreName(id: string): string {
  return getGenre(id).name
}
