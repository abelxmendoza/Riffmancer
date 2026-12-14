import { describe, expect, it } from 'vitest'
import { euclid, euclidLine, parseEuclidAsk } from './euclid'
import { applyEdit } from './edit'
import { respondSong } from '../assistant/songBrain'
import { generateSong } from './generate'

const str = (pattern: boolean[]) => pattern.map((on) => (on ? 'x' : '.')).join('')

describe('euclid', () => {
  it('spreads hits evenly', () => {
    expect(str(euclid(3, 8))).toBe('x..x..x.')
    expect(str(euclid(4, 16))).toBe('x...x...x...x...')
    expect(str(euclid(5, 8))).toBe('x.xx.xx.')
    expect(euclid(0, 8).some(Boolean)).toBe(false)
    expect(euclid(16, 16).every(Boolean)).toBe(true)
  })

  it('has exactly k hits and gaps differ by at most one', () => {
    for (let k = 1; k <= 16; k++) {
      const pattern = euclid(k, 16)
      expect(pattern.filter(Boolean).length).toBe(k)
      const onsets = pattern.flatMap((on, index) => (on ? [index] : []))
      const gaps = onsets.map((onset, index) => ((onsets[(index + 1) % onsets.length] - onset + 16) % 16) || 16)
      expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThanOrEqual(1)
    }
  })

  it('rotates and builds 16-step lines', () => {
    expect(str(euclid(4, 16, 2))).toBe('..x...x...x...x.')
    expect(euclidLine(3, 0, 8)).toBe('X..x..x.X..x..x.')
    expect(euclidLine(4)).toBe('X...x...x...x...')
    expect(euclidLine(4)).toHaveLength(16)
  })

  it('understands plain asks', () => {
    expect(parseEuclidAsk('5 kicks spread evenly')).toMatchObject({ voice: 'kick', hits: 5, cycle: 16 })
    expect(parseEuclidAsk('euclidean 7 on the hats, shifted 2')).toMatchObject({ voice: 'closedHat', hits: 7, rotate: 2 })
    expect(parseEuclidAsk('tresillo kick')).toMatchObject({ voice: 'kick', hits: 3, cycle: 8 })
    expect(parseEuclidAsk('cinquillo on the snare')).toMatchObject({ voice: 'snare', hits: 5, cycle: 8 })
    expect(parseEuclidAsk('spread five low tom hits evenly')).toMatchObject({ voice: 'tomLow', hits: 5 })
    expect(parseEuclidAsk('make the kick heavier')).toBeUndefined()
    expect(parseEuclidAsk('make it 140 bpm')).toBeUndefined()
  })

  it('edits one drum and leaves the rest', () => {
    const song = generateSong('post-punk', { seed: 7 })
    const before = song.sections[0].drums
    const { song: next, summary } = applyEdit(song, { type: 'euclid', voice: 'kick', hits: 5, section: 1 })
    expect(next.sections[0].drums.kick).toBe(euclidLine(5))
    expect(next.sections[0].drums.snare).toBe(before.snare)
    expect(summary).toMatch(/spread 5 kick hits evenly/)
    expect(applyEdit(song, { type: 'euclid', voice: 'kick', hits: 0, section: 1 }).song.sections[0].drums.kick).toBeUndefined()
    expect(() => applyEdit(song, { type: 'euclid', voice: 'cowbell' as never, hits: 3 })).toThrow()
  })

  it('Fret applies it', () => {
    const song = generateSong('reggaeton', { seed: 3 })
    const reply = respondSong('tresillo kick in the chorus', song)
    expect(reply.edits).toContainEqual(expect.objectContaining({ type: 'euclid', voice: 'kick', hits: 3, cycle: 8 }))
    expect(reply.text.toLowerCase()).toContain('tresillo')
  })
})
