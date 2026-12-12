import { describe, expect, it } from 'vitest'
import { applyEdit } from './edit'
import { generateSong } from './generate'
import { describeHearing, rankGenres, songLike } from './like'
import { analyzeSong } from './listen'
import { A_MINOR, D_MAJOR, fakeSong } from './listenFixtures'
import { seededRandom } from './random'

const metal = analyzeSong(fakeSong({ bpm: 160, chords: A_MINOR, distorted: true, hats: 4 }))
const dnb = analyzeSong(fakeSong({ bpm: 174, chords: A_MINOR, subBass: true, hats: 4 }))
const reggaeton = analyzeSong(fakeSong({ bpm: 95, chords: D_MAJOR, subBass: true }))
const house = analyzeSong(fakeSong({ bpm: 124, chords: D_MAJOR }))
const punk = analyzeSong(fakeSong({ bpm: 190, chords: D_MAJOR, distorted: true }))

describe('listening to a song', () => {
  it('hears the tempo, give or take half or double time', () => {
    for (const [features, bpm] of [[metal, 160], [dnb, 174], [reggaeton, 95], [house, 124], [punk, 190]] as const) {
      const ratio = features.bpm / bpm
      const close = [0.5, 1, 2].some((fold) => Math.abs(ratio - fold) / fold < 0.03)
      expect(close, `${bpm} heard as ${features.bpm}`).toBe(true)
    }
  })

  it('hears the key on clean songs', () => {
    expect([dnb.root, dnb.scale]).toEqual([9, 'minor'])
    expect([reggaeton.root, reggaeton.scale]).toEqual([2, 'major'])
    expect([house.root, house.scale]).toEqual([2, 'major'])
    expect(metal.root).toBe(9)
  })

  it('tells distorted from clean, and heavy low end', () => {
    expect(describeHearing(metal)).toMatchObject({ dirty: true, clean: false })
    expect(describeHearing(punk).dirty).toBe(true)
    expect(describeHearing(house)).toMatchObject({ dirty: false, clean: true })
    expect(describeHearing(reggaeton).heavyLow).toBe(true)
    expect(describeHearing(dnb)).toMatchObject({ heavyLow: true, busy: true })
  })

  it('refuses clips that are too short', () => {
    expect(() => analyzeSong(fakeSong({ bpm: 120, chords: A_MINOR, seconds: 2 }))).toThrow(/too short/)
  })
})

describe('making a song like it', () => {
  it('picks the closest genre', () => {
    expect(rankGenres(metal)[0].genreId).toBe('metal')
    expect(['metal', 'punk']).toContain(rankGenres(punk)[0].genreId)
    expect(rankGenres(dnb)[0]).toMatchObject({ genreId: 'drum-and-bass' })
    expect(rankGenres(reggaeton)[0].genreId).toBe('reggaeton')
    expect(rankGenres(house)[0].genreId).toBe('house')
  })

  it('writes a new song with a matching band, tempo and key', () => {
    const like = songLike(metal, seededRandom(1))
    expect(like.edit).toMatchObject({ type: 'new_song', genre: 'metal', root: 9, scale: 'minor' })
    expect(like.edit.bpm).toBeGreaterThanOrEqual(155)
    expect(like.edit.sounds?.chords).toMatch(/distort|palm|guitar/)
    expect(like.heard.join(', ')).toMatch(/BPM, (maybe )?A minor, dirty and distorted/)
    const song = applyEdit(generateSong('post-punk', { seed: 3 }), like.edit).song
    expect(song).toMatchObject({ genreId: 'metal', root: 9, scale: 'minor' })
    expect(song.sounds.chords.sample).toBeDefined()

    const clean = songLike(reggaeton, seededRandom(2))
    expect(clean.edit.sounds?.chords).not.toMatch(/distort/)
    expect(clean.edit.sounds?.bass).toMatch(/808|sub/)
  })

  it('lets the player pick the genre and keeps the feel', () => {
    const like = songLike(metal, seededRandom(1), 'punk')
    expect(like.edit).toMatchObject({ genre: 'punk', root: 9 })
    expect(Math.abs((like.edit.bpm ?? 0) - 160)).toBeLessThanOrEqual(2)
  })
})

describe('Fret and the listener', () => {
  it('opens the listener for songs people like', async () => {
    const { respondSong } = await import('../assistant/songBrain')
    const song = generateSong('punk', { seed: 1 })
    expect(respondSong('make something like a song I like', song).listen).toEqual({ genre: undefined })
    expect(respondSong('record a song off the radio', undefined).listen).toBeDefined()
    expect(respondSong('listen to this track and make a metal one', song).listen).toEqual({ genre: 'metal' })
    expect(respondSong('upload a song', song).listen).toBeDefined()
    expect(respondSong('copy the vocal effects from a song I like', song).listen).toBeUndefined()
    expect(respondSong('record vocals over this', song).listen).toBeUndefined()
    expect(respondSong('make a metal song', song).listen).toBeUndefined()
  })
})
