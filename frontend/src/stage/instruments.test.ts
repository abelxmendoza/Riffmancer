import { describe, expect, it } from 'vitest'
import { generateSong } from '../song/generate'
import type { SongSpec } from '../song/spec'
import { bassStrings, followNotes, HAND_SPAN, keysWindow, KEY_WINDOW, partInstrument, partLabel } from './instruments'

const GUITAR = [40, 45, 50, 55, 59, 64]
const BASS = [28, 33, 38, 43]

const withSound = (song: SongSpec, part: 'chords' | 'lead', changes: Partial<SongSpec['sounds']['lead']>): SongSpec =>
  ({ ...song, sounds: { ...song.sounds, [part]: { ...song.sounds[part], ...changes } } })

describe('which instrument plays each part', () => {
  const song = generateSong('post-punk', { seed: 3 })

  it('always puts the bass on a bass neck', () => {
    expect(partInstrument(song, 'bass')).toBe('bass')
    expect(partLabel(song, 'bass')).toBe('Bass')
  })

  it('shows a recorded guitar lead on a guitar, not on keys', () => {
    const shred = withSound(song, 'lead', { sample: 'distortion_guitar', name: 'Lead' })
    expect(partInstrument(shred, 'lead')).toBe('guitar')
    expect(partLabel(shred, 'lead')).toBe('Lead guitar')
  })

  it('keeps synths and pianos on keys', () => {
    const synth = withSound(song, 'lead', { sample: undefined, cab: undefined, ampTight: undefined, name: 'Saw lead' })
    expect(partInstrument(synth, 'lead')).toBe('keys')
    const piano = withSound(song, 'chords', { sample: 'acoustic_grand_piano' })
    expect(partInstrument({ ...piano, guitar: undefined }, 'chords')).toBe('keys')
    expect(partLabel({ ...piano, guitar: undefined }, 'chords')).toBe('Keys')
  })

  it('treats chords as guitar when the song has a guitar tuning and amp', () => {
    const rock = withSound({ ...song, guitar: { tuning: 'drop-d', amp: 'crunch' } as SongSpec['guitar'] }, 'chords', { sample: undefined, name: 'Pad' })
    expect(partInstrument(rock, 'chords')).toBe('guitar')
  })

  it('gives a five-string bass rig five strings', () => {
    const five = { ...song, bassRig: { model: 'active-five', amp: 'grind' } } as SongSpec
    expect(bassStrings(five)).toHaveLength(5)
  })
})

describe('following notes along the neck', () => {
  it('stays near where the hand already is', () => {
    // A (57) is fret 2 on G, 7 on D or 12 on A: with the hand at 7 it should stay there.
    const { frettings, position } = followNotes([57], GUITAR, 7)
    expect(frettings).toHaveLength(1)
    expect(frettings[0].fret).toBeGreaterThanOrEqual(position)
    expect(frettings[0].fret).toBeLessThanOrEqual(position + HAND_SPAN)
    expect(Math.abs(position - 7)).toBeLessThanOrEqual(2)
  })

  it('slides up the neck for a high line', () => {
    let hand = 1
    for (const note of [64, 67, 71, 74, 76]) hand = followNotes([note], GUITAR, hand).position
    expect(hand).toBeGreaterThan(5)
  })

  it('plays a chord on separate strings within one hand', () => {
    const { frettings } = followNotes([40, 47, 52], GUITAR, 1)
    expect(new Set(frettings.map((f) => f.string)).size).toBe(frettings.length)
    expect(frettings).toHaveLength(3)
  })

  it('moves notes below the neck up an octave', () => {
    const { frettings } = followNotes([16], BASS, 1)
    expect(frettings[0].midi).toBe(28)
  })
})

describe('the scrolling keys strip', () => {
  it('stays put while the notes fit', () => {
    expect(keysWindow([60, 64, 67], 48)).toBe(48)
  })

  it('slides to the notes when they leave the window', () => {
    const low = keysWindow([84, 88], 48)
    expect(low).toBeLessThanOrEqual(84)
    expect(low + KEY_WINDOW).toBeGreaterThan(88)
    expect(low % 12).toBe(0)
  })
})
