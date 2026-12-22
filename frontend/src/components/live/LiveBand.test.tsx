import { describe, expect, it } from 'vitest'
import { generateSong } from '../../song/generate'
import { bandWithout } from './LiveBand'

describe('band without your parts', () => {
  const song = generateSong('post-punk', { seed: 3 })

  it('drops only the parts you play, and vocals drop nothing', () => {
    const band = bandWithout(song, ['bass', 'guitar'])
    expect(band.levels.bass).toBe(0)
    expect(band.levels.chords).toBe(0)
    expect(band.levels.drums).toBe(song.levels.drums)
    expect(band.levels.lead).toBe(song.levels.lead)
    expect(bandWithout(song, ['vocals']).levels).toEqual(song.levels)
    expect(song.levels.bass).toBeGreaterThan(0)
  })
})
