import { describe, expect, it } from 'vitest'
import { applyChorus, chorusRegions, chorusSources, previewChorus } from './chorusClone'
import type { Clip, Take, Track } from './project'

const text = '[Verse]\nOpening\n[Chorus]\nFirst words\nSecond words\n[Verse]\nMiddle\n[Chorus]\nOther words\nSecond words\n[Outro]\nEnd'
const times = [0.5, 4, 6, 10, 12, 14.5, 20]
const take = (id: string): Take => ({ id, audioId: id + '-audio', duration: 24, name: id, createdAt: 1 })
const a = take('Take A'), b = take('Take B')
const clip = (id: string, t: Take, start: number, length: number): Clip => ({
  id, start, length, offset: start, takes: [t], activeTakeId: t.id,
})
const track = (): Track => ({
  id: 'voice', clips: [clip('a', a, 3.8, 2), clip('b', b, 5.8, 2.2)],
  passes: [{ start: 0, take: a }, { start: 0, take: b }],
} as Track)

describe('chorus cloning', () => {
  it('aligns distinct recorded versions phrase by phrase without changing audio', () => {
    const regions = chorusRegions(text, times, 24)
    expect(regions).toHaveLength(2)
    const source = chorusSources(track(), regions[0]).find(s => s.id === b.id)!
    const preview = previewChorus(track(), regions[0], source, regions)
    const target = preview.targets[0]
    expect(target.status).toBe('ready')
    expect(target.differentWords).toBe(true)
    expect(target.clips[0].start).toBeCloseTo(11.8)
    expect(target.clips[1].start).toBeCloseTo(14.3)
    expect(target.clips.every(c => c.takes[0].audioId === b.audioId)).toBe(true)
    expect(target.passes[0].words?.[4]).toBe('First words')
  })
  it('keeps existing destination takes unless replacement is explicitly enabled', () => {
    const regions = chorusRegions(text, times, 24)
    const current = track()
    current.clips.push(clip('dest', a, 11.8, 2))
    const source = chorusSources(current, regions[0])[0]
    const blocked = previewChorus(current, regions[0], source, regions)
    expect(blocked.targets[0].status).toBe('occupied')
    const preview = previewChorus(current, regions[0], source, regions, true)
    const result = applyChorus(current, preview, regions, [regions[1].id], true)
    expect(result.passes?.some(p => p.take.id === a.id)).toBe(true)
    expect(current.clips.some(c => c.id === 'dest')).toBe(true)
    expect(result.clips.some(c => c.id === 'dest')).toBe(false)
  })
  it('refuses missing phrases and unsafe cuts, allowing verified quiet tails', () => {
    const regions = chorusRegions(text, times, 24)
    const current = track()
    const source = chorusSources(current, regions[0])[0]
    const shorter = regions.map((r, i) => i ? { ...r, lines: r.lines.map((l, j) => j ? l : { ...l, end: l.start + 1 }) } : r)
    expect(previewChorus(current, regions[0], source, shorter).targets[0].status).toBe('incompatible')
    expect(previewChorus(current, regions[0], source, shorter, false, () => true).targets[0].status).toBe('ready')
    expect(previewChorus(current, regions[0], { ...source, clips: source.clips.slice(0, 1) }, regions).targets[0].status).toBe('incompatible')
  })
  it('excludes pre-choruses and rejects unordered timing', () => {
    expect(chorusRegions('[Pre-Chorus]\nBuild\n[Chorus 1]\nSing it', [0, 2], 5)).toHaveLength(1)
    expect(chorusRegions(text, [0, 2, 1], 24)).toEqual([])
  })
})
