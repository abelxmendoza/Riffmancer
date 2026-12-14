import { variationLibraryFor, type GenreDefinition } from '../genres'
import { scoreArrangement } from './compatibility'
import { mulberry32 } from './random'
import type { Arrangement, ArrangementPart, CompatibilityResult, SectionSpec } from './types'

export type GenerationResult =
  | { ok: true; arrangement: Arrangement }
  | { ok: false; reason: 'No compatible alternative found' }

const SEARCH_LIMIT = 32

export function generateSong(genre: GenreDefinition, seed: number, recentIds: readonly string[] = []): GenerationResult {
  const library = variationLibraryFor(genre)
  const recent = new Set(recentIds)
  const candidates: Arrangement[] = []
  for (let attempt = 0; attempt < SEARCH_LIMIT; attempt += 1) {
    const candidateSeed = seed * 1009 + attempt
    const random = mulberry32(candidateSeed)
    const progression = pick(library.progressions, random)
    const structure = pick(library.structures, random)
    const arrangement: Arrangement = {
      id: `${genre.id}-${seed}-${attempt}-${progression.id}-${structure.id}`,
      seed: candidateSeed,
      genreId: genre.id,
      bpm: Math.round(genre.bpm.min + random() * (genre.bpm.max - genre.bpm.min)),
      root: Math.floor(random() * 12),
      scale: genre.key.scale,
      progressionId: progression.id,
      progression: [...progression.degrees],
      structureId: structure.id,
      sections: structure.sections.map((section) => ({ ...section })),
      compatibility: emptyCompatibility(),
    }
    arrangement.compatibility = scoreArrangement(genre, arrangement)
    if (arrangement.compatibility.compatible && !recent.has(arrangement.id)) candidates.push(arrangement)
  }
  return best(candidates)
}

export function generatePart(
  genre: GenreDefinition,
  base: Arrangement,
  part: ArrangementPart,
  seed: number,
  recentIds: readonly string[] = [],
): GenerationResult {
  const library = variationLibraryFor(genre)
  const pool = part === 'riff' ? library.riffs : library[part]
  const recent = new Set(recentIds)
  const candidates: Arrangement[] = []
  for (let attempt = 0; attempt < SEARCH_LIMIT; attempt += 1) {
    const candidateSeed = seed * 1009 + attempt
    const random = mulberry32(candidateSeed)
    const sections = base.sections.map((section): SectionSpec => {
      const alternatives = pool.filter((phrase) => phrase.id !== section[part])
      const selected = alternatives.length ? pick(alternatives, random).id : section[part]
      return { ...section, [part]: selected }
    })
    if (sections.every((section, index) => section[part] === base.sections[index][part])) continue
    const arrangement: Arrangement = {
      ...base,
      id: `${base.id}-${part}-${seed}-${attempt}`,
      seed: candidateSeed,
      sections,
      compatibility: emptyCompatibility(),
    }
    arrangement.compatibility = scoreArrangement(genre, arrangement)
    if (arrangement.compatibility.compatible && !recent.has(arrangement.id)) candidates.push(arrangement)
  }
  return best(candidates)
}

function best(candidates: Arrangement[]): GenerationResult {
  if (!candidates.length) return { ok: false, reason: 'No compatible alternative found' }
  candidates.sort((left, right) => right.compatibility.score - left.compatibility.score || left.id.localeCompare(right.id))
  return { ok: true, arrangement: candidates[0] }
}

function pick<T>(items: readonly T[], random: () => number): T {
  return items[Math.min(items.length - 1, Math.floor(random() * items.length))]
}

function emptyCompatibility(): CompatibilityResult {
  return { score: 0, compatible: false, hardFailures: [], findings: [] }
}
