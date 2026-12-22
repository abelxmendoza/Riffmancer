import type { SynthPart } from '../engine/types'
import { EXTRA_PATCHES } from '../genres/patches'
import { GENRES, type SynthPatch } from '../genres'

export type PresetFilterTag = 'part' | 'all' | 'dark' | 'bright' | 'heavy' | 'spacious' | 'clean'

export interface PresetDescriptor {
  id: string
  name: string
  patch: SynthPatch
  roles: SynthPart[]
  genres: string[]
  tags: string[]
  summary: string
}

export interface PresetMatch {
  preset: PresetDescriptor
  score: number
  reason: string
}

const SYNONYMS: Record<string, string[]> = {
  dark: ['dark', 'darker', 'warm', 'warmer', 'mellow', 'deep', 'moody', 'goth', 'brooding', 'low'],
  bright: ['bright', 'brighter', 'crisp', 'sharp', 'glassy', 'glass', 'sparkly', 'cutting', 'lead'],
  heavy: ['heavy', 'heavier', 'dirty', 'gritty', 'distorted', 'distortion', 'crunchy', 'gnarly', 'chug', 'metal', 'punk', 'aggressive', 'fuzz'],
  spacious: ['spacious', 'spacey', 'dreamy', 'shoegaze', 'ambient', 'reverb', 'echo', 'washy', 'ethereal', 'atmospheric', 'pad'],
  shimmer: ['shimmer', 'chorus', '80s', 'wide', 'post-punk', 'coldwave', 'cure', 'joy'],
  clean: ['clean', 'cleaner', 'pure', 'smooth', 'soft', 'gentle', 'liquid'],
  sub: ['sub', '808', 'reese', 'low', 'rumble', 'punchy', 'fat'],
  acid: ['acid', 'squelch', 'squelchy', '303', 'resonant', 'synthy'],
  pad: ['pad', 'pads', 'sustained', 'strings', 'wash'],
  pluck: ['pluck', 'plucky', 'arpeggio', 'arp', 'staccato', 'snappy', 'keys', 'bleep'],
}

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

function deriveTags(patch: SynthPatch, roles: SynthPart[], genres: string[]): string[] {
  const tags = new Set<string>()
  if (patch.cutoff <= 1200) { tags.add('dark'); tags.add('warm') }
  if (patch.cutoff >= 3200) { tags.add('bright'); tags.add('crisp') }
  if (patch.drive >= 0.25) { tags.add('heavy'); tags.add('gritty'); tags.add('distorted') }
  if (patch.drive === 0) tags.add('clean')
  if (patch.chorus >= 0.25) { tags.add('shimmer'); tags.add('wide'); tags.add('80s'); tags.add('chorus') }
  if (patch.reverb >= 0.3 || patch.delay >= 0.25) { tags.add('spacious'); tags.add('dreamy') }
  if (patch.attack >= 0.15) { tags.add('pad'); tags.add('ambient') }
  if (patch.decay <= 0.25 && patch.sustain <= 0.45) tags.add('pluck')
  if (patch.octave <= -1 || patch.wave === 'sine') { tags.add('sub'); tags.add('deep') }
  if (patch.resonance >= 6) { tags.add('acid'); tags.add('squelchy') }
  if (patch.wave.startsWith('fat')) tags.add('fat')

  const words = patch.name.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
  for (const word of words) tags.add(word)
  for (const role of roles) tags.add(role)
  for (const genre of genres) tags.add(genre)
  return [...tags]
}

function buildSummary(patch: SynthPatch): string {
  const traits: string[] = []
  if (patch.drive >= 0.45) traits.push('high-gain grit')
  else if (patch.drive >= 0.2) traits.push('subtle crunch')
  else traits.push('clean')

  if (patch.cutoff <= 1100) traits.push('dark/warm')
  else if (patch.cutoff >= 3500) traits.push('bright/crisp')

  if (patch.chorus >= 0.25) traits.push('chorus shimmer')
  if (patch.reverb >= 0.35 || patch.delay >= 0.25) traits.push('spacious tail')
  if (patch.octave <= -1 || patch.wave === 'sine') traits.push('deep low end')
  if (patch.attack >= 0.15) traits.push('slow pad swell')

  return traits.slice(0, 3).join(' · ')
}

function inferExtraRoles(patch: SynthPatch): SynthPart[] {
  const lower = patch.name.toLowerCase()
  if (lower.includes('sub') || lower.includes('bass')) return ['bass']
  if (lower.includes('pad')) return ['chords', 'lead']
  if (lower.includes('keys')) return ['chords', 'lead']
  return ['lead', 'chords']
}

let cachedCatalog: PresetDescriptor[] | null = null

export function presetCatalog(): PresetDescriptor[] {
  if (cachedCatalog) return cachedCatalog

  const byName = new Map<string, { patch: SynthPatch; roles: Set<SynthPart>; genres: Set<string> }>()
  const add = (patch: SynthPatch, roles: SynthPart[], genreId?: string) => {
    const existing = byName.get(patch.name)
    if (existing) {
      roles.forEach((role) => existing.roles.add(role))
      if (genreId) existing.genres.add(genreId)
      return
    }
    byName.set(patch.name, {
      patch,
      roles: new Set(roles),
      genres: new Set(genreId ? [genreId] : []),
    })
  }

  for (const genre of GENRES) {
    add(genre.sounds.lead, ['lead'], genre.id)
    add(genre.sounds.chords, ['chords'], genre.id)
    add(genre.sounds.bass, ['bass'], genre.id)
    if (genre.sounds.riff) add(genre.sounds.riff, ['lead', 'chords'], genre.id)
  }

  for (const extra of EXTRA_PATCHES) {
    add(extra, inferExtraRoles(extra))
  }

  cachedCatalog = [...byName.values()].map(({ patch, roles, genres }) => {
    const roleList = [...roles]
    const genreList = [...genres]
    return {
      id: slug(patch.name),
      name: patch.name,
      patch,
      roles: roleList,
      genres: genreList,
      tags: deriveTags(patch, roleList, genreList),
      summary: buildSummary(patch),
    }
  })

  return cachedCatalog
}

export function findPresetByName(name: string): PresetDescriptor | undefined {
  const target = name.trim().toLowerCase()
  if (!target) return undefined
  return presetCatalog().find((item) => item.name.toLowerCase() === target)
}

function expandQueryTokens(query: string): string[] {
  const tokens = query.toLowerCase().replace(/[^a-z0-9#-\s]/g, ' ').split(/\s+/).filter(Boolean)
  const expanded = new Set<string>(tokens)
  for (const token of tokens) {
    for (const [canonical, aliases] of Object.entries(SYNONYMS)) {
      if (aliases.includes(token)) expanded.add(canonical)
    }
  }
  return [...expanded]
}

export function findPresets(
  query: string,
  options: { part?: SynthPart; genreId?: string; currentPatchName?: string; limit?: number } = {},
): PresetMatch[] {
  const { part, genreId, currentPatchName, limit = 3 } = options
  const normalized = query.trim().toLowerCase()
  const tokens = expandQueryTokens(normalized)
  const catalog = presetCatalog()

  const scored: PresetMatch[] = []

  for (const preset of catalog) {
    const lowerName = preset.name.toLowerCase()
    let score = 0
    const matchedReasons: string[] = []

    if (normalized && lowerName === normalized) {
      score += 100
      matchedReasons.push('exact name')
    } else if (normalized && (normalized.includes(lowerName) || (normalized.length >= 4 && lowerName.includes(normalized)))) {
      score += 65
      matchedReasons.push('name match')
    }

    const nameWords = lowerName.split(/[^a-z0-9]+/).filter((w) => w.length >= 3)
    for (const word of nameWords) {
      if (tokens.includes(word)) {
        score += 18
        if (!matchedReasons.includes(word)) matchedReasons.push(word)
      }
    }

    for (const token of tokens) {
      if (preset.tags.includes(token) && !['lead', 'bass', 'chords'].includes(token)) {
        score += 12
        if (!matchedReasons.includes(token)) matchedReasons.push(token)
      }
    }

    if (part && preset.roles.includes(part)) {
      score += 15
    } else if (part && !preset.roles.includes(part)) {
      score -= 8
    }

    if (genreId && preset.genres.includes(genreId)) {
      score += 6
    }

    if (currentPatchName && preset.name.toLowerCase() === currentPatchName.toLowerCase()) {
      score -= 6
    }

    if (score > 10 || (matchedReasons.length > 0 && score > 0)) {
      scored.push({
        preset,
        score,
        reason: matchedReasons.length > 0 ? matchedReasons.slice(0, 3).join(' + ') : preset.summary,
      })
    }
  }

  return scored.sort((a, b) => b.score - a.score || a.preset.name.localeCompare(b.preset.name)).slice(0, limit)
}

/** Mix-aware preset recommender: picks contrasting textures so lead/chords/bass don't clash. */
export function recommendComplementaryPresets(
  part: SynthPart,
  currentPatches: Partial<Record<SynthPart, SynthPatch>>,
  genreId?: string,
  limit = 3,
): PresetMatch[] {
  const catalog = presetCatalog()
  const currentName = currentPatches[part]?.name
  const chordsDark = (currentPatches.chords?.cutoff ?? 2000) < 1600
  const chordsHeavy = (currentPatches.chords?.drive ?? 0) >= 0.3
  const leadBright = (currentPatches.lead?.cutoff ?? 2000) >= 3000

  const scored: PresetMatch[] = catalog
    .filter((preset) => preset.roles.includes(part) && preset.name !== currentName)
    .map((preset) => {
      let score = 20
      const reasons: string[] = []

      if (part === 'lead') {
        if (chordsDark && preset.patch.cutoff >= 2600) {
          score += 18
          reasons.push('cuts over dark chords')
        }
        if (chordsHeavy && preset.patch.drive <= 0.25) {
          score += 12
          reasons.push('stays clear over heavy chords')
        }
      } else if (part === 'bass') {
        if (leadBright && preset.patch.cutoff <= 1400) {
          score += 15
          reasons.push('anchors bright lead')
        }
        if (preset.tags.includes('sub') || preset.tags.includes('deep')) {
          score += 10
          reasons.push('solid low end')
        }
      } else if (part === 'chords') {
        if (leadBright && preset.patch.cutoff <= 2200) {
          score += 14
          reasons.push('leaves room for lead')
        }
      }

      if (genreId && preset.genres.includes(genreId)) {
        score += 8
        reasons.push('fits genre')
      }

      return {
        preset,
        score,
        reason: reasons.length > 0 ? reasons.join(' · ') : preset.summary,
      }
    })

  return scored.sort((a, b) => b.score - a.score || a.preset.name.localeCompare(b.preset.name)).slice(0, limit)
}

export function filterPresets(part: SynthPart, filter: PresetFilterTag, search = ''): PresetDescriptor[] {
  const catalog = presetCatalog()
  const needle = search.trim().toLowerCase()
  return catalog.filter((preset) => {
    if (filter === 'part' && !preset.roles.includes(part)) return false
    if (filter !== 'part' && filter !== 'all' && !preset.tags.includes(filter)) return false
    if (!needle) return true
    return (
      preset.name.toLowerCase().includes(needle)
      || preset.summary.toLowerCase().includes(needle)
      || preset.tags.some((tag) => tag.includes(needle))
    )
  })
}

export function cyclePreset(currentName: string, part: SynthPart, direction: 1 | -1): PresetDescriptor {
  const pool = presetCatalog().filter((preset) => preset.roles.includes(part))
  const list = pool.length > 0 ? pool : presetCatalog()
  const cleanCurrent = currentName.replace(/ \(edited\)$/, '').toLowerCase()
  const index = list.findIndex((preset) => preset.name.toLowerCase() === cleanCurrent)
  if (index === -1) return list[0]
  return list[(index + direction + list.length) % list.length]
}
