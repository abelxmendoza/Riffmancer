import { describe, expect, it } from 'vitest'
import { getGenre, METAL_KINDS } from './genres'
import { nextMetalKind, nextSongSession } from './nextSong'
import { sessionForGenre } from './session'
import { generateSong } from '../song/generate'
import { applyEdit } from '../song/edit'
import { respondSong } from '../assistant/songBrain'

function seeded(seed: number) {
  let state = seed >>> 0 || 1
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

describe('Next song (Jam)', () => {
  it('plain metal cycles through every kind, never repeating', () => {
    let session = sessionForGenre(getGenre('metal'))
    const seen: string[] = []
    for (let press = 0; press < METAL_KINDS.length; press += 1) {
      session = nextSongSession(session).session
      seen.push(session.genreId)
    }
    expect(seen).toEqual(METAL_KINDS.map((genre) => genre.id))
    expect(nextMetalKind('metal-industrial')).toBe('metal-thrash')
    expect(nextSongSession(session).session.genreId).not.toBe(session.genreId)
  })

  it('other genres get new bass, chord rhythm, drums and progression', () => {
    const random = seeded(1234)
    let session = sessionForGenre(getGenre('darkwave'))
    for (let press = 0; press < 6; press += 1) {
      const before = session
      session = nextSongSession(session, random).session
      const changed =
        session.genreId !== before.genreId ||
        session.bassPattern !== before.bassPattern ||
        session.chordsPattern !== before.chordsPattern ||
        session.progression.join() !== before.progression.join() ||
        JSON.stringify(session.grids) !== JSON.stringify(before.grids)
      expect(changed).toBe(true)
      if (session.genreId === before.genreId) {
        expect(session.bassPattern).toBeTruthy()
        expect(session.chordsPattern).toBeTruthy()
        expect(session.bassPattern).not.toBe(before.bassPattern ?? getGenre(before.genreId).bass)
        expect(session.chordsPattern).not.toBe(before.chordsPattern ?? getGenre(before.genreId).chords)
      }
    }
  })

  it('sometimes lands on a sister style', () => {
    const labels = new Set<string>()
    for (let seed = 1; seed < 40; seed += 1) {
      labels.add(nextSongSession(sessionForGenre(getGenre('darkwave')), seeded(seed)).label)
    }
    expect([...labels].some((label) => label.includes('sister style'))).toBe(true)
    expect([...labels].some((label) => label.includes('new take'))).toBe(true)
  })
})

describe('Next song (Create)', () => {
  it('metal rotates kinds; other genres change patterns', () => {
    let song = generateSong('metal', { seed: 5 })
    const kinds: string[] = []
    for (let press = 0; press < 4; press += 1) {
      song = applyEdit(song, { type: 'next_song' }).song
      kinds.push(song.genreId)
    }
    expect(kinds).toEqual(['metal-thrash', 'metal-death', 'metal-black', 'metal-doom'])
    expect(song.sections.some((section) => section.kind === 'solo')).toBe(true)

    const dark = generateSong('darkwave', { seed: 9 })
    const next = applyEdit(dark, { type: 'next_song' }).song
    const fingerprint = (spec: typeof dark) => spec.sections.map((section) => `${section.bass}|${section.chords}|${JSON.stringify(section.drums)}`).join(';')
    expect(fingerprint(next)).not.toBe(fingerprint(dark))
  })

  it('Fret understands "next" and "I need to hear shredding"', () => {
    const song = generateSong('metal', { seed: 3 })
    expect(respondSong('next', song).edits).toEqual([{ type: 'next_song' }])
    expect(respondSong('another song', song).edits).toEqual([{ type: 'next_song' }])
    const noSolo = { ...song, sections: song.sections.filter((section) => section.kind !== 'solo') }
    expect(respondSong('I need to hear shredding', noSolo).edits).toContainEqual({ type: 'add_section', kind: 'solo', bars: 8 })
  })
})
