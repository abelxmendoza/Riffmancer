import { describe, expect, it } from 'vitest'
import { getGenre } from '../genres'
import {
  cyclePreset,
  filterPresets,
  findPresetByName,
  findPresets,
  presetCatalog,
  recommendComplementaryPresets,
} from './catalog'

describe('preset catalog and offline matcher', () => {
  it('indexes every genre and extra patch with roles, tags, and summaries', () => {
    const all = presetCatalog()
    expect(all.length).toBeGreaterThanOrEqual(20)
    const warmPad = findPresetByName('Warm pad')
    expect(warmPad).toBeDefined()
    expect(warmPad?.tags).toContain('spacious')
    expect(warmPad?.tags).toContain('pad')
    expect(warmPad?.roles).toContain('chords')
  })

  it('matches exact preset names and vibe descriptors offline', () => {
    const exact = findPresets('Acid squelch', { part: 'lead' })
    expect(exact[0]?.preset.name).toBe('Acid squelch')

    const dreamy = findPresets('dreamy warm pad', { part: 'chords' })
    expect(dreamy.length).toBeGreaterThan(0)
    expect(dreamy[0].preset.tags).toEqual(expect.arrayContaining(['spacious']))

    const subBass = findPresets('deep sub bass', { part: 'bass' })
    expect(subBass.length).toBeGreaterThan(0)
    expect(subBass[0].preset.roles).toContain('bass')
  })

  it('recommends complementary mix-aware presets without repeating the active patch', () => {
    const genre = getGenre('post-punk')
    const recs = recommendComplementaryPresets('lead', {
      bass: genre.sounds.bass,
      chords: genre.sounds.chords,
      lead: genre.sounds.lead,
    }, genre.id)
    expect(recs.length).toBe(3)
    expect(recs.every((match) => match.preset.name !== genre.sounds.lead.name)).toBe(true)
  })

  it('filters by tag/search and cycles smoothly forward and backward', () => {
    const darkBass = filterPresets('bass', 'dark')
    expect(darkBass.length).toBeGreaterThan(0)

    const first = filterPresets('lead', 'part')[0]
    const next = cyclePreset(first.name, 'lead', 1)
    expect(next.name).not.toBe(first.name)
    const back = cyclePreset(next.name, 'lead', -1)
    expect(back.name).toBe(first.name)
  })
})
