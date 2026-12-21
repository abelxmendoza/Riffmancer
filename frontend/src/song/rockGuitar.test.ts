import { describe, expect, it } from 'vitest'
import { getGenre, isRiffGenre, kindsOf, ROCK_KINDS } from '../beatmaker/genres'
import { generateSolo } from '../beatmaker/solo'
import { findGenre } from '../assistant/engine'
import { respondSong } from '../assistant/songBrain'
import { applyEdit } from './edit'
import { generateSong } from './generate'
import { RIFF_KINDS, RIFF_PATTERN, riffHit, riffNotes } from './metalRiffs'
import { acousticEvents, guitarRiffEvents, SongConductor, STRUM_DOWN, STRUM_UP } from './player'
import { parseGuitarPlay } from './guitar'

const play = (song: ReturnType<typeof generateSong>, steps: number) => {
  const conductor = new SongConductor(() => song)
  return Array.from({ length: steps }, () => conductor.tick())
}

describe('rock kinds', () => {
  it('every rock and metal kind has written riffs in valid notation', () => {
    for (const genre of [...ROCK_KINDS, ...kindsOf('metal-thrash')]) {
      const kind = RIFF_KINDS[genre.id]
      expect(kind, genre.id).toBeDefined()
      for (const riff of [...kind.riffs.verse, ...kind.riffs.chorus, ...kind.riffs.breakdown]) expect(riff, `${genre.id}: ${riff}`).toMatch(RIFF_PATTERN)
    }
  })

  it('a rock song plays on recorded guitar, round bass and a roomy kit', () => {
    for (const genre of ROCK_KINDS) {
      const song = generateSong(genre.id, { seed: 3 })
      expect(isRiffGenre(song.genreId)).toBe(true)
      expect(song.sounds.chords.sample, genre.id).toMatch(/guitar/)
      expect(song.sounds.bass.sample).toBe('electric_bass_finger')
      expect(song.kit.room).toBeGreaterThanOrEqual(0.3)
      expect(song.sections.some((section) => section.kind === 'solo')).toBe(true)
      expect(song.sections.every((section) => section.riff)).toBe(true)
    }
  })

  it('blues rock is a twelve-bar shuffle', () => {
    const song = generateSong('rock-blues', { seed: 1 })
    expect(song.swing).toBeGreaterThan(0.2)
    const verse = song.sections.find((section) => section.kind === 'verse')!
    expect(verse.bars).toBe(12)
    expect(verse.progression).toHaveLength(12)
  })

  it('boogie dyads and open chords read right', () => {
    expect(riffNotes(riffHit('Y---', 0)!, 40)).toEqual([40, 49])
    expect(riffNotes(riffHit('Z---', 0)!, 40)).toEqual([40, 50])
    expect(riffHit('O-o-', 0)?.chord).toBe('down')
    expect(riffHit('O-o-', 2)?.chord).toBe('up')
    // An open G chord on the neck, strummed down: six-ish notes, lowest first.
    const [event] = guitarRiffEvents('O---------------', 0, { root: 7, scale: 'major', degree: 1 }, 40)
    expect(event.part === 'chords' && event.strum).toBe(STRUM_DOWN)
    expect(event.part === 'chords' && event.notes.length).toBeGreaterThanOrEqual(4)
    expect(event.part === 'chords' && event.notes.map((note) => note % 12).every((pc) => [7, 11, 2].includes(pc))).toBe(true)
  })

  it('Next moves through the rock kinds and stays in the family', () => {
    let song = generateSong('rock', { seed: 9 })
    const seen: string[] = []
    for (let press = 0; press < ROCK_KINDS.length; press += 1) {
      song = applyEdit(song, { type: 'next_song' }).song
      seen.push(song.genreId)
    }
    expect(seen).toEqual(ROCK_KINDS.map((genre) => genre.id))
  })

  it('blues solos bend and stay in the box', () => {
    const solo = generateSolo(getGenre('rock-blues'), 4)
    expect(solo.some((note) => note.bend)).toBe(true)
    expect(solo.every((note) => [7, 9, 10, 11, 13, 14, 16, 17].includes(note.scaleStep))).toBe(true)
  })
})

describe('Fret knows the names', () => {
  it.each([
    ['make a classic rock song', 'rock-classic'], ['hard rock please', 'rock-hard'], ['some glam rock', 'rock-hard'], ['a blues shuffle', 'rock-blues'],
    ['grunge song', 'rock-grunge'], ['stoner rock jam', 'rock-stoner'], ['90s alt rock', 'rock-alt'], ['garage rock', 'rock-garage'], ['southern rock song', 'rock-southern'],
    ['a rock song', 'rock'], ['melodic death metal', 'metal-melodeath'], ['deathcore', 'metal-deathcore'], ['grindcore', 'metal-grind'], ['sludge metal', 'metal-sludge'],
    ['industrial metal', 'metal-industrial'], ['industrial', 'ebm'], ['speed metal', 'metal-thrash'], ['symphonic metal', 'metal-power'], ['gothic metal', 'metal-doom'],
    ['prog metal', 'metal-djent'], ['death metal', 'metal-death'], ['folk song', 'acoustic'], ['post punk', 'post-punk'], ['punk rock', 'punk'],
  ])('%s → %s', (text, id) => expect(findGenre(text)).toBe(id))

  it('a named rock kind beats a same-name style; indie rock stays a style', () => {
    expect(respondSong('make a grunge song', undefined).edits?.[0]).toMatchObject({ type: 'new_song', genre: 'rock-grunge' })
    expect(respondSong('make an indie rock song', undefined).edits?.[0]).toMatchObject({ type: 'new_song', style: 'indie-rock' })
  })
})

describe('acoustic guitar', () => {
  it('strums down on the beat and up on the offbeat', () => {
    const song = generateSong('acoustic', { seed: 2 })
    const chords = play(song, 512).flatMap((tick) => tick.events.filter((event) => event.part === 'chords').map((event) => ({ step: tick.step, event })))
    expect(chords.length).toBeGreaterThan(4)
    for (const { step, event } of chords) {
      if (event.part !== 'chords') continue
      expect(event.notes.length).toBeGreaterThanOrEqual(4)
      expect(event.strum).toBe(step % 4 === 0 ? STRUM_DOWN : STRUM_UP)
    }
  })

  it('fingerpicks one string at a time on the eighths', () => {
    const song = { ...generateSong('acoustic', { seed: 2 }), guitarPlay: 'fingers' as const }
    const ticks = play(song, 32)
    const picked = ticks.flatMap((tick) => tick.events.filter((event) => event.part === 'chords').map((event) => ({ step: tick.step, event })))
    expect(picked.length).toBeGreaterThan(8)
    for (const { step, event } of picked) {
      expect(step % 2).toBe(0)
      expect(event.part === 'chords' && event.notes).toHaveLength(1)
    }
  })

  it('leaves electric guitars alone', () => {
    const song = generateSong('post-punk', { seed: 2 })
    const events = [{ part: 'chords' as const, notes: [48, 52, 55], steps: 2, velocity: 1, muted: false }]
    expect(acousticEvents(song, events, { root: 0, scale: 'major', degree: 1 }, 0, true)).toBe(events)
  })

  it('Fret: fingerpick it, strum it, make it acoustic, nylon', () => {
    expect(parseGuitarPlay('fingerpick the chords')).toEqual({ style: 'fingers' })
    expect(parseGuitarPlay('travis picking please')).toEqual({ style: 'fingers' })
    expect(parseGuitarPlay('make it acoustic')).toEqual({ style: 'strum' })
    expect(parseGuitarPlay('nylon guitar, fingerstyle')).toEqual({ style: 'fingers', nylon: true })
    expect(parseGuitarPlay('make it heavier')).toBeUndefined()
    const song = generateSong('post-punk', { seed: 2 })
    const reply = respondSong('make it acoustic and fingerpick it', song)
    expect(reply.edits).toContainEqual({ type: 'guitar_play', style: 'fingers' })
    const { song: next, summary } = applyEdit(song, { type: 'guitar_play', style: 'fingers' })
    expect(next.sounds.chords.sample).toBe('acoustic_guitar_steel')
    expect(next.guitarPlay).toBe('fingers')
    expect(summary).toMatch(/fingerpicks/)
  })
})

describe('acoustic new songs', () => {
  it('a new acoustic song always lands on an acoustic guitar', () => {
    let song = generateSong('post-punk', { seed: 1 })
    for (let seed = 0; seed < 6; seed += 1) {
      song = applyEdit({ ...song, seed: seed * 7919 + 3 }, { type: 'new_song', genre: 'acoustic' }).song
      expect(song.sounds.chords.sample).toMatch(/^acoustic_guitar/)
    }
  })
})
