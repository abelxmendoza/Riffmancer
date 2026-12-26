import { variationLibraryFor, type GenreDefinition } from '../genres'
import { NOTE_NAMES, SCALE_LABELS } from '../theory'
import { scoreArrangement } from './compatibility'
import type { Arrangement, SectionKind, SectionSpec } from './types'

export interface ActiveSectionPosition {
  section: SectionSpec
  sectionIndex: number
  barInSection: number
  totalBars: number
}

export const SECTION_KINDS: readonly SectionKind[] = ['intro', 'verse', 'chorus', 'bridge', 'break', 'outro']

export function totalArrangementBars(arrangement: Pick<Arrangement, 'sections'>): number {
  return arrangement.sections.reduce((sum, section) => sum + Math.max(1, section.bars), 0)
}

/** Resolves which section and bar-within-section a 0-based song bar falls on (looping seamlessly). */
export function sectionAtBar(arrangement: Pick<Arrangement, 'sections'>, bar: number): ActiveSectionPosition | undefined {
  if (!arrangement.sections.length) return undefined
  const totalBars = totalArrangementBars(arrangement)
  if (totalBars <= 0) return undefined
  let offset = ((bar % totalBars) + totalBars) % totalBars
  for (let sectionIndex = 0; sectionIndex < arrangement.sections.length; sectionIndex += 1) {
    const section = arrangement.sections[sectionIndex]
    const bars = Math.max(1, section.bars)
    if (offset < bars) {
      return { section, sectionIndex, barInSection: offset, totalBars }
    }
    offset -= bars
  }
  const last = arrangement.sections.length - 1
  return { section: arrangement.sections[last], sectionIndex: last, barInSection: 0, totalBars }
}

function finalizeEdit(genre: GenreDefinition, base: Arrangement, sections: SectionSpec[], tag: string): Arrangement {
  const next: Arrangement = {
    ...base,
    id: `${base.genreId}-edit-${tag}-${sections.length}`,
    sections: sections.map((section) => ({ ...section })),
    compatibility: { score: 0, compatible: false, hardFailures: [], findings: [] },
  }
  next.compatibility = scoreArrangement(genre, next)
  return next
}

export function moveSection(genre: GenreDefinition, arrangement: Arrangement, index: number, direction: -1 | 1): Arrangement {
  const target = index + direction
  if (index < 0 || index >= arrangement.sections.length || target < 0 || target >= arrangement.sections.length) {
    return arrangement
  }
  const sections = arrangement.sections.map((section) => ({ ...section }))
  const [moved] = sections.splice(index, 1)
  sections.splice(target, 0, moved)
  return finalizeEdit(genre, arrangement, sections, `move-${index}-${target}`)
}

export function duplicateSection(genre: GenreDefinition, arrangement: Arrangement, index: number): Arrangement {
  if (index < 0 || index >= arrangement.sections.length) return arrangement
  const sections = arrangement.sections.map((section) => ({ ...section }))
  sections.splice(index + 1, 0, { ...sections[index] })
  return finalizeEdit(genre, arrangement, sections, `dup-${index}`)
}

export function removeSection(genre: GenreDefinition, arrangement: Arrangement, index: number): Arrangement {
  if (arrangement.sections.length <= 1 || index < 0 || index >= arrangement.sections.length) {
    return arrangement
  }
  const sections = arrangement.sections.filter((_, i) => i !== index)
  return finalizeEdit(genre, arrangement, sections, `rm-${index}`)
}

export function addSection(genre: GenreDefinition, arrangement: Arrangement, kind: SectionKind): Arrangement {
  const library = variationLibraryFor(genre)
  const templateMatch = library.structures.flatMap((s) => s.sections).find((s) => s.kind === kind)
  const fallback: SectionSpec = {
    kind,
    bars: kind === 'intro' || kind === 'outro' || kind === 'break' ? 2 : 4,
    drums: library.drums[0]?.id ?? 'default-drums',
    bass: library.bass[0]?.id ?? 'default-bass',
    riff: library.riffs[0]?.id ?? 'default-riff',
    chords: library.chords[0]?.id ?? 'default-chords',
    breakdown: kind === 'break' ? true : undefined,
  }
  const created: SectionSpec = templateMatch ? { ...templateMatch } : fallback
  const sections = [...arrangement.sections.map((s) => ({ ...s })), created]
  return finalizeEdit(genre, arrangement, sections, `add-${kind}`)
}

export function updateSection(
  genre: GenreDefinition,
  arrangement: Arrangement,
  index: number,
  patch: Partial<Pick<SectionSpec, 'kind' | 'bars' | 'drums' | 'bass' | 'riff' | 'chords' | 'breakdown'>>,
): Arrangement {
  if (index < 0 || index >= arrangement.sections.length) return arrangement
  const sections = arrangement.sections.map((section, i) => {
    if (i !== index) return { ...section }
    const nextBars = patch.bars !== undefined ? Math.max(1, Math.min(16, Math.round(patch.bars))) : section.bars
    return { ...section, ...patch, bars: nextBars }
  })
  return finalizeEdit(genre, arrangement, sections, `upd-${index}`)
}

/** Concise musician-friendly summary of what a previewed variation changes vs the active arrangement. */
export function summarizeArrangementDiff(current: Arrangement, candidate: Arrangement): string[] {
  const changes: string[] = []
  if (current.bpm !== candidate.bpm) {
    changes.push(`Tempo ${current.bpm} → ${candidate.bpm} BPM`)
  }
  if (current.root !== candidate.root || current.scale !== candidate.scale) {
    const fromKey = `${NOTE_NAMES[current.root]} ${SCALE_LABELS[current.scale].toLowerCase()}`
    const toKey = `${NOTE_NAMES[candidate.root]} ${SCALE_LABELS[candidate.scale].toLowerCase()}`
    changes.push(`Key ${fromKey} → ${toKey}`)
  }
  if (current.progression.join('-') !== candidate.progression.join('-')) {
    changes.push(`Chords ${current.progression.join('-')} → ${candidate.progression.join('-')}`)
  }
  if (current.sections.length !== candidate.sections.length || totalArrangementBars(current) !== totalArrangementBars(candidate)) {
    changes.push(`Form ${candidate.sections.length} sections (${totalArrangementBars(candidate)} bars)`)
  }

  for (const part of ['drums', 'bass', 'riff', 'chords'] as const) {
    let diffCount = 0
    const len = Math.max(current.sections.length, candidate.sections.length)
    for (let i = 0; i < len; i += 1) {
      if (current.sections[i]?.[part] !== candidate.sections[i]?.[part]) diffCount += 1
    }
    if (diffCount > 0) {
      changes.push(`Updated ${part} in ${diffCount} section${diffCount === 1 ? '' : 's'}`)
    }
  }

  if (changes.length === 0) {
    changes.push('No structural differences detected')
  }
  return changes
}
