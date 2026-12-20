import { describe, expect, it } from 'vitest'
import { applyEdits } from './edit'
import { generateSong } from './generate'
import { paletteFor, PALETTES } from './palettes'
import { getStyle } from './styles'

const WRONG = /alto_sax|flute|violin|acoustic_guitar|electric_piano|marimba/

describe('goth club genres', () => {
  it('darkwave and EBM styles use their own engines', () => {
    expect(getStyle('darkwave')?.genre).toBe('darkwave')
    expect(getStyle('ebm')?.genre).toBe('ebm')
  })

  it('have their own sound sets', () => {
    for (const id of ['darkwave', 'ebm', 'darksynth']) expect(paletteFor(id)).toBe(PALETTES[id])
  })

  it('never land on sax, flute, violin, acoustic guitar or electric piano, even after Next', () => {
    for (const genre of ['darksynth', 'darkwave', 'ebm', 'post-punk']) {
      let song = applyEdits(generateSong('punk', { seed: 9 }), [{ type: 'new_song', genre }]).song
      for (let press = 0; press < 6; press += 1) {
        for (const part of ['bass', 'chords', 'lead'] as const) expect(song.sounds[part].sample ?? '').not.toMatch(WRONG)
        song = applyEdits(song, [{ type: 'next_song' }]).song
      }
    }
  })
})
