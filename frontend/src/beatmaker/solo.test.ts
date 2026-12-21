import { describe, expect, it } from 'vitest'
import { getGenre, METAL_KINDS } from './genres'
import { bassDoublingRiff } from './pattern'
import { Conductor, type BandSong } from './conductor'
import { parseDrumPattern } from './pattern'
import { generateSolo, soloEventsAt, soloLeadPattern, SOLO_STEPS } from './solo'
import { inScale } from './theory'

describe('metal kinds', () => {
  it('has fifteen distinct kinds with tuning, amp and riff-doubling bass', () => {
    expect(METAL_KINDS).toHaveLength(15)
    expect(new Set(METAL_KINDS.map((genre) => genre.id)).size).toBe(15)
    for (const genre of METAL_KINDS) {
      expect(genre.family).toBe('metal')
      expect(genre.tuning?.label).toBeTruthy()
      expect(genre.amp).toBeTruthy()
      expect(genre.bassDoublesRiff).toBe(true)
      expect(genre.sounds.chords.drive).toBeGreaterThan(0.75)
      expect(genre.sounds.chords.cabinet).toBeGreaterThan(0)
    }
    // Distinct drum feels: blast (death) vs half-time stomp (doom) vs bounce (nu).
    const kickHits = (id: string) => (getGenre(id).drums.main.kick ?? '').split('').filter((char) => char !== '.').length
    expect(kickHits('metal-death')).toBeGreaterThan(kickHits('metal-doom') * 4)
    expect(getGenre('metal-doom').bpm.default).toBeLessThan(90)
    expect(getGenre('metal-thrash').bpm.default).toBeGreaterThan(170)
  })

  it('bass doubling turns chugs into root hits', () => {
    expect(bassDoublingRiff('X.mmX.mmX.mmX.mm')).toBe('R.rrR.rrR.rrR.rr')
    expect(bassDoublingRiff('m..m..m...m..m..')).toBe('r..r..r...r..r..')
  })
})

describe('solo generator', () => {
  it('shreds: dense notes, bends, ends on a held bend, deterministic per seed', () => {
    const genre = getGenre('metal-thrash')
    const solo = generateSolo(genre, 42)
    expect(solo.length).toBeGreaterThan(40)
    expect(solo.some((note) => (note.bend ?? 0) >= 2)).toBe(true)
    expect(solo.at(-1)?.steps).toBeGreaterThanOrEqual(4)
    expect(generateSolo(genre, 42)).toEqual(solo)
    expect(generateSolo(genre, 43)).not.toEqual(solo)
    for (const note of solo) {
      expect(note.step).toBeGreaterThanOrEqual(0)
      expect(note.step).toBeLessThan(SOLO_STEPS)
    }
  })

  it('styles differ: doom is sparse bends, black metal is tremolo, djent has gaps', () => {
    const doom = generateSolo(getGenre('metal-doom'), 7)
    expect(doom.length).toBeLessThan(12)
    expect(doom.every((note) => (note.bend ?? 0) > 0)).toBe(true)
    const black = generateSolo(getGenre('metal-black'), 7)
    expect(black.length).toBe(64)
    const djent = generateSolo(getGenre('metal-djent'), 7)
    expect(djent.length).toBeLessThan(40)
    expect(djent.some((note, index) => index > 0 && note.step - djent[index - 1].step > 1)).toBe(true)
  })

  it('solo notes land in the scale against the current chord', () => {
    const genre = getGenre('metal-death')
    const solo = generateSolo(genre, 99)
    for (let step = 0; step < SOLO_STEPS; step += 1) {
      for (const event of soloEventsAt(solo, step, { root: genre.key.root, scale: genre.key.scale, degree: 1 })) {
        if (event.part === 'lead') expect(inScale(event.notes[0], genre.key.root, genre.key.scale)).toBe(true)
      }
    }
    expect(soloLeadPattern(genre, 99)).toMatch(/^[0-9\-.]{64}$/)
  })

  it('conductor plays the solo over the band and doubles the riff on bass', () => {
    const genre = getGenre('metal-groove')
    const song: BandSong = {
      genre,
      grids: { main: parseDrumPattern(genre.drums.main), alt: parseDrumPattern(genre.drums.alt) },
      variation: 'main',
      progression: genre.progression,
      root: genre.key.root,
      scale: genre.key.scale,
      parts: { drums: true, bass: true, chords: true },
    }
    const conductor = new Conductor(() => song)
    conductor.queueSolo()
    let leadNotes = 0
    let bassSteps: number[] = []
    let chordSteps: number[] = []
    for (let i = 0; i < SOLO_STEPS + 16; i += 1) {
      const tick = conductor.tick()
      leadNotes += tick.events.filter((event) => event.part === 'lead').length
      if (tick.bar === 0) {
        if (tick.events.some((event) => event.part === 'bass')) bassSteps.push(tick.step)
        if (tick.events.some((event) => event.part === 'chords')) chordSteps.push(tick.step)
      }
    }
    expect(leadNotes).toBeGreaterThan(30)
    expect(bassSteps).toEqual(chordSteps)
  })
})
