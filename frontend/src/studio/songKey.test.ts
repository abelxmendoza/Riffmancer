import { describe, expect, it } from 'vitest'
import { movePart } from '../rehearse/store'
import { activeTake, addTakes, audioIdsIn } from './project'
import { createSingProject } from './singMode'
import { freshCopy, hasSung, inKey, keyWords, songTakes, suggestKey, sungRange } from './songKey'

const song = () => createSingProject({
  name: 'Night Bus', genre: 'post-punk', bpm: 120, guide: { root: 1, scale: 'minor', voice: 'low', notes: false },
  band: { audioId: 'band', duration: 60 }, lead: { audioId: 'lead', duration: 60 }, backing: { audioId: 'back', duration: 60 },
  text: 'one line', times: [1], timesEstimated: false, notes: [[1, 2, 60], [2, 4, 64]],
})
const playing = (project: ReturnType<typeof song>) => project.tracks.filter((track) => track.clips.length).map((track) => activeTake(track.clips[0]).audioId)

describe('changing the key', () => {
  it('plays the moved recordings and keeps the untouched ones', () => {
    const lower = inKey(song(), -3, new Map([['band', 'band-3'], ['lead', 'lead-3'], ['back', 'back-3']]))
    expect(playing(lower).sort()).toEqual(['back-3', 'band-3', 'lead-3'])
    expect([...audioIdsIn(lower)]).toEqual(expect.arrayContaining(['band', 'lead', 'back']))
    expect(lower.sing).toMatchObject({ key: -3, notes: [[1, 2, 57], [2, 4, 61]] })
    expect(lower.lyrics?.guide?.root).toBe(10)
  })

  it('always starts from the original, so keys never pile up', () => {
    const lower = inKey(song(), -3, new Map([['band', 'a'], ['lead', 'b'], ['back', 'c']]))
    expect(songTakes(lower).map((take) => take.plain).sort()).toEqual(['back', 'band', 'lead'])
    const higher = inKey(lower, 2, new Map([['band', 'd'], ['lead', 'e'], ['back', 'f']]))
    expect(playing(higher).sort()).toEqual(['d', 'e', 'f'])
    expect(higher.sing?.notes?.[0][2]).toBe(62)
    const back = inKey(higher, 0, new Map())
    expect(playing(back).sort()).toEqual(['back', 'band', 'lead'])
    expect(back.sing?.key).toBeUndefined()
    expect(back.sing?.notes).toEqual(song().sing?.notes)
    expect(back.lyrics?.guide?.root).toBe(1)
    expect([...audioIdsIn(back)].sort()).toEqual(['back', 'band', 'lead'])
  })

  it('makes a copy without your takes and leaves the song alone', () => {
    const start = song(), voice = start.tracks.find((track) => track.kind === 'vocal')!
    const sung = addTakes(start, voice.id, 1, [{ id: 't', audioId: 'mine', duration: 5, name: 'Take 1', createdAt: 1 }])
    expect([hasSung(start), hasSung(sung)]).toEqual([false, true])
    const copy = freshCopy(sung, ['Night Bus', 'Night Bus (new key)'])
    expect(copy.name).toBe('Night Bus (new key 2)')
    expect(copy.id).not.toBe(sung.id)
    expect(hasSung(copy)).toBe(false)
    expect(audioIdsIn(copy).has('mine')).toBe(false)
    expect(hasSung(sung)).toBe(true)
  })

  it('says how far, and finds the range without slips', () => {
    expect([keyWords(-2), keyWords(3), keyWords(0)]).toEqual(['2 lower', '3 higher', 'Original key'])
    expect(sungRange([[0, 10, 50], [10, 20, 62], [20, 20.05, 90]])).toEqual({ low: 50, high: 62 })
    expect(sungRange([])).toBeUndefined()
  })

  it('suggests the smallest move that fits a voice', () => {
    expect(suggestKey({ low: 48, high: 62 }, 'low')).toEqual({ semitones: 0, octave: 0 })
    expect(suggestKey({ low: 52, high: 67 }, 'low')).toEqual({ semitones: -3, octave: 0 })
    expect(suggestKey({ low: 60, high: 76 }, 'low')).toEqual({ semitones: 0, octave: -12 })
  })

  it('moves a learned part, letting go of strings chosen for the old key', () => {
    const part = movePart({ notes: [{ start: 0, end: 1, midi: 28, velocity: 1, string: 0, pinned: true }, { start: 1, end: 2, midi: 28, velocity: 1 }], tuning: 'bass', octaves: true }, 'Bass', -2)
    expect(part.notes!.map((note) => note.midi)).toEqual([26, 26])
    expect(part.notes![0].string).toBeUndefined()
    expect(part.tuning).not.toBe('bass')
    expect(part.octaves).toBe(true)
  })
})
