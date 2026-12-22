import type { GenreDefinition } from '../genres'
import type { ArrangementPart, GenreVariationLibrary } from './types'

const DRUM_SYMBOLS = /^[Xxo.]{16}$/
const BASS_SYMBOLS = /^[Rr3578.-]{16}$/
const RIFF_SYMBOLS = /^[1-8.-]{16}$/
const CHORD_SYMBOLS = /^[Xxm.-]{16}$/

const expectedBars = (kind: string) => kind === 'intro' || kind === 'outro' ? 2 : 4

export function validateVariationLibrary(genre: GenreDefinition): string[] {
  const library = genre.variations
  if (!library) return [`Genre ${genre.id} has no variation library.`]
  const errors: string[] = []

  for (const progression of library.progressions) {
    for (const degree of progression.degrees) {
      if (degree < 1 || degree > 7) errors.push(`Progression ${progression.id} contains degree ${degree}; expected 1-7.`)
    }
  }

  for (const phrase of library.drums) {
    for (const line of Object.values(phrase.pattern)) {
      if (line.length !== 16) errors.push(`Drums phrase ${phrase.id} must contain exactly 16 steps per voice.`)
      else if (!DRUM_SYMBOLS.test(line)) errors.push(`Drums phrase ${phrase.id} contains unsupported symbols.`)
    }
  }
  validateTextPhrases(library.bass, 'Bass', BASS_SYMBOLS, errors)
  validateTextPhrases(library.riffs, 'Riff', RIFF_SYMBOLS, errors)
  validateTextPhrases(library.chords, 'Chords', CHORD_SYMBOLS, errors)

  const ids: Record<ArrangementPart, Set<string>> = {
    drums: new Set(library.drums.map((phrase) => phrase.id)),
    bass: new Set(library.bass.map((phrase) => phrase.id)),
    riff: new Set(library.riffs.map((phrase) => phrase.id)),
    chords: new Set(library.chords.map((phrase) => phrase.id)),
  }
  for (const structure of library.structures) {
    for (const section of structure.sections) {
      if (section.bars !== expectedBars(section.kind)) errors.push(`Structure ${structure.id} uses ${section.bars} bars for ${section.kind}; expected ${expectedBars(section.kind)}.`)
      for (const part of Object.keys(ids) as ArrangementPart[]) {
        if (!ids[part].has(section[part])) errors.push(`Structure ${structure.id} references missing ${part} phrase ${section[part]}.`)
      }
    }
  }
  return errors
}

function validateTextPhrases(
  phrases: GenreVariationLibrary['bass'] | GenreVariationLibrary['riffs'] | GenreVariationLibrary['chords'],
  label: string,
  symbols: RegExp,
  errors: string[],
) {
  for (const phrase of phrases) {
    if (phrase.pattern.length !== 16) errors.push(`${label} phrase ${phrase.id} must contain exactly 16 steps.`)
    else if (!symbols.test(phrase.pattern)) errors.push(`${label} phrase ${phrase.id} contains unsupported symbols.`)
  }
}
