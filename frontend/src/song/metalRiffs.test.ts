import { describe, expect, it } from 'vitest'
import { METAL_KINDS } from '../beatmaker/genres'
import { generateSong } from './generate'
import { getGuitarTuning } from './guitar'
import { kickFromRiff, RIFF_KINDS, riffHit, riffNotes, riffRoot, RIFF_PATTERN } from './metalRiffs'
import { SongConductor } from './player'
import { songProblems, totalBars } from './spec'

describe('metal riffs', () => {
  it('reads chugs, single notes and power chords', () => {
    expect(riffHit('M.mm3-P---Q-----', 0)).toMatchObject({ offset: 0, muted: true, accent: true })
    expect(riffHit('M.mm3-P---Q-----', 2)).toMatchObject({ muted: true, accent: false })
    expect(riffHit('M.mm3-P---Q-----', 4)).toMatchObject({ offset: 3, power: false, steps: 2 })
    expect(riffHit('M.mm3-P---Q-----', 6)).toMatchObject({ offset: 0, power: true, steps: 4 })
    expect(riffHit('M.mm3-P---Q-----', 10)).toMatchObject({ offset: 1, power: true, steps: 6 })
    expect(riffHit('M.mm3-P---Q-----', 1)).toBeUndefined()
    expect(riffNotes({ offset: 1, power: true, muted: false, accent: true, steps: 1 }, 36)).toEqual([37, 44, 49])
  })

  it('puts the riff on the low string of the tuning', () => {
    expect(riffRoot(0, 36)).toBe(36)
    expect(riffRoot(4, 40)).toBe(40)
    expect(riffRoot(1, 35)).toBe(37)
  })

  it('locks the kick to the riff', () => {
    expect(kickFromRiff('M..M..M...M..M..')).toBe('X..X..X...X..X..')
  })

  it('has valid riffs and a real tuning for all ten kinds', () => {
    for (const genre of METAL_KINDS) {
      const kind = RIFF_KINDS[genre.id]
      expect(kind, genre.id).toBeDefined()
      expect(getGuitarTuning(kind.tuning).id, genre.id).toBe(kind.tuning)
      for (const riff of [...kind.riffs.verse, ...kind.riffs.chorus, ...kind.riffs.breakdown]) expect(riff, `${genre.id}: ${riff}`).toMatch(RIFF_PATTERN)
    }
  })
})

describe('metal songs on real guitars', () => {
  it('every kind writes a valid song with riffs, recorded guitars and its tuning', () => {
    for (const genre of METAL_KINDS) {
      const song = generateSong(genre.id, { seed: 7 })
      expect(songProblems(song), genre.id).toEqual([])
      expect(song.guitar?.tuning).toBe(RIFF_KINDS[genre.id].tuning)
      expect(song.sounds.chords.sample, genre.id).toMatch(/guitar/)
      expect(song.sounds.lead.sample, genre.id).toMatch(/guitar/)
      expect(song.sounds.bass.sample).toBe('electric_bass_pick')
      expect(song.kit.set).toBe('acoustic')
      expect(song.sections.every((section) => section.riff)).toBe(true)
      expect(song.sections.filter((section) => section.parts.lead).every((section) => section.kind === 'solo')).toBe(true)
    }
  })

  it('plays the riff on the low string, the bass doubles it, and the solo plays', () => {
    const song = generateSong('metal-metalcore', { seed: 5 })
    const low = getGuitarTuning(song.guitar!.tuning).strings[0]
    const conductor = new SongConductor(() => song)
    let doubled = 0
    let lowest = 127
    let soloNotes = 0
    for (let step = 0; step < totalBars(song) * 16; step += 1) {
      const tick = conductor.tick()
      const guitar = tick.events.find((event) => event.part === 'chords')
      const bass = tick.events.find((event) => event.part === 'bass')
      if (guitar && 'notes' in guitar) lowest = Math.min(lowest, ...guitar.notes)
      if (guitar && 'notes' in guitar && bass && 'notes' in bass && bass.notes[0] === guitar.notes[0] - 12) doubled += 1
      if (song.sections[tick.sectionIndex].kind === 'solo' && tick.events.some((event) => event.part === 'lead')) soloNotes += 1
    }
    expect(lowest).toBe(low)
    expect(doubled).toBeGreaterThan(100)
    expect(soloNotes).toBeGreaterThan(10)
  })

  it('leaves non-metal songs alone', () => {
    const song = generateSong('punk', { seed: 3 })
    expect(song.sections.some((section) => section.riff)).toBe(false)
  })
})

describe('metal songs keep their guitars through edits', () => {
  it('new song, Next and change genre all stay on the recorded guitar rig', async () => {
    const { applyEdits } = await import('./edit')
    const start = generateSong('punk', { seed: 5 })
    const checks = [
      applyEdits(start, [{ type: 'new_song', genre: 'metal-death' }]).song,
      applyEdits(applyEdits(start, [{ type: 'new_song', genre: 'metal-thrash' }]).song, [{ type: 'next_song' }]).song,
      applyEdits(start, [{ type: 'change_genre', genre: 'metal-groove' }]).song,
    ]
    for (const song of checks) {
      expect(song.sounds.chords.sample).toMatch(/guitar/)
      expect(song.sounds.bass.sample).toBe('electric_bass_pick')
      expect(song.guitar).toBeDefined()
      expect(song.sections.some((section) => section.riff)).toBe(true)
    }
  })
})
