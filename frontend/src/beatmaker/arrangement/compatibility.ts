import { variationLibraryFor, type GenreDefinition } from '../genres'
import { validateVariationLibrary } from './validation'
import type { Arrangement, CompatibilityFinding, CompatibilityResult, GenreVariationLibrary, SectionSpec } from './types'

type ScoredRule = { points: number; finding: CompatibilityFinding }

export function scoreArrangement(genre: GenreDefinition, arrangement: Arrangement): CompatibilityResult {
  const library = variationLibraryFor(genre)
  const hardFailures = arrangementFailures(genre, library, arrangement)
  const rules = [
    kickBassRule(library, arrangement.sections),
    crowdingRule(library, arrangement.sections),
    registerRule(library, arrangement.sections),
    chorusDensityRule(library, arrangement.sections),
    cadenceRule(arrangement.progression),
  ]
  const score = Math.max(0, Math.min(100, 82 + rules.reduce((total, rule) => total + rule.points, 0)))
  return {
    score,
    compatible: hardFailures.length === 0 && score >= 75,
    hardFailures,
    findings: [
      ...hardFailures.map((message): CompatibilityFinding => ({ severity: 'error', message })),
      ...rules.map((rule) => rule.finding),
    ],
  }
}

function arrangementFailures(genre: GenreDefinition, library: GenreVariationLibrary, arrangement: Arrangement): string[] {
  const errors = validateVariationLibrary({ ...genre, variations: library })
  for (const degree of arrangement.progression) {
    if (degree < 1 || degree > 7) errors.push(`Arrangement progression contains degree ${degree}; expected 1-7.`)
  }
  const phraseIds = {
    drums: new Set(library.drums.map((phrase) => phrase.id)),
    bass: new Set(library.bass.map((phrase) => phrase.id)),
    riff: new Set(library.riffs.map((phrase) => phrase.id)),
    chords: new Set(library.chords.map((phrase) => phrase.id)),
  }
  for (const section of arrangement.sections) {
    for (const part of ['drums', 'bass', 'riff', 'chords'] as const) {
      if (!phraseIds[part].has(section[part])) errors.push(`Arrangement references missing ${part} phrase ${section[part]}.`)
    }
  }
  return [...new Set(errors)]
}

function kickBassRule(library: GenreVariationLibrary, sections: SectionSpec[]): ScoredRule {
  let bassAttacks = 0
  let aligned = 0
  for (const section of sections) {
    const kick = phrase(library.drums, section.drums)?.pattern.kick ?? ''
    const bass = phrase(library.bass, section.bass)?.pattern ?? ''
    for (let step = 0; step < 16; step += 1) {
      if (!isAttack(bass[step])) continue
      bassAttacks += 1
      if (isAttack(kick[step])) aligned += 1
    }
  }
  const ratio = bassAttacks ? aligned / bassAttacks : 0
  return ratio >= 0.25
    ? { points: 5, finding: { severity: 'positive', message: 'Kick and bass lock together on the groove.' } }
    : { points: -4, finding: { severity: 'warning', message: 'Kick and bass share few intentional attacks.' } }
}

function crowdingRule(library: GenreVariationLibrary, sections: SectionSpec[]): ScoredRule {
  let crowded = 0
  for (const section of sections) {
    const bass = phrase(library.bass, section.bass)?.pattern ?? ''
    const riff = phrase(library.riffs, section.riff)?.pattern ?? ''
    const chords = phrase(library.chords, section.chords)?.pattern ?? ''
    for (let step = 0; step < 16; step += 1) {
      if (isAttack(bass[step]) && isAttack(riff[step]) && isAttack(chords[step])) crowded += 1
    }
  }
  const tooCrowded = crowded > Math.max(8, sections.length * 8)
  return tooCrowded
    ? { points: -28, finding: { severity: 'warning', message: 'Bass, riff, and chords are crowded on too many steps.' } }
    : { points: 4, finding: { severity: 'positive', message: 'The instruments leave each other rhythmic space.' } }
}

function registerRule(library: GenreVariationLibrary, sections: SectionSpec[]): ScoredRule {
  let overlaps = 0
  for (const section of sections) {
    const bass = phrase(library.bass, section.bass)?.pattern ?? ''
    const riff = phrase(library.riffs, section.riff)?.pattern ?? ''
    for (let step = 0; step < 16; step += 1) {
      if (bass[step] === '8' && (riff[step] === '1' || riff[step] === '2')) overlaps += 1
    }
  }
  return overlaps > sections.length
    ? { points: -4, finding: { severity: 'warning', message: 'The high bass and low riff overlap in register.' } }
    : { points: 2, finding: { severity: 'positive', message: 'Bass and riff occupy distinct registers.' } }
}

function chorusDensityRule(library: GenreVariationLibrary, sections: SectionSpec[]): ScoredRule {
  const verses = sections.filter((section) => section.kind === 'verse')
  const choruses = sections.filter((section) => section.kind === 'chorus' && !section.breakdown)
  if (!verses.length || !choruses.length) return { points: 0, finding: { severity: 'positive', message: 'Section density is intentionally compact.' } }
  const verseDensity = average(verses.map((section) => sectionDensity(library, section)))
  const chorusDensity = average(choruses.map((section) => sectionDensity(library, section)))
  return chorusDensity >= verseDensity
    ? { points: 4, finding: { severity: 'positive', message: 'The chorus lifts with equal or greater density.' } }
    : { points: -7, finding: { severity: 'warning', message: 'Chorus density is lower than the verse.' } }
}

function cadenceRule(progression: number[]): ScoredRule {
  const finalDegree = progression.at(-1)
  return finalDegree === 1 || finalDegree === 5
    ? { points: 5, finding: { severity: 'positive', message: 'The progression ends on a stable cadence.' } }
    : { points: -2, finding: { severity: 'warning', message: 'The progression ends with unresolved tension.' } }
}

function sectionDensity(library: GenreVariationLibrary, section: SectionSpec): number {
  const drums = phrase(library.drums, section.drums)?.pattern
  const drumHits = drums ? Object.values(drums).reduce((total, line) => total + countAttacks(line), 0) : 0
  return drumHits
    + countAttacks(phrase(library.bass, section.bass)?.pattern ?? '')
    + countAttacks(phrase(library.riffs, section.riff)?.pattern ?? '')
    + countAttacks(phrase(library.chords, section.chords)?.pattern ?? '')
}

const isAttack = (symbol: string | undefined) => Boolean(symbol && symbol !== '.' && symbol !== '-')
const countAttacks = (pattern: string) => [...pattern].filter(isAttack).length
const average = (values: number[]) => values.reduce((total, value) => total + value, 0) / Math.max(1, values.length)
const phrase = <T extends { id: string }>(phrases: T[], id: string) => phrases.find((candidate) => candidate.id === id)
