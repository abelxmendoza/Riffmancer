import { describe, expect, it } from 'vitest'
import { respondSong } from '../assistant/songBrain'
import { applyEdits } from './edit'
import { generateSong } from './generate'
import { findMood, moodEdit, MOODS } from './moods'
import { songProblems } from './spec'
import { tasteChoice, tasteVersions } from './taste'

describe('moods and moments', () => {
  it('every mood writes a valid song', () => {
    for (const mood of MOODS) {
      const outcome = applyEdits(generateSong('punk', { seed: 3 }), [moodEdit(mood)])
      expect(outcome.errors, mood.id).toEqual([])
      expect(songProblems(outcome.song), mood.id).toEqual([])
    }
  })

  it('understands feelings in plain words', () => {
    expect(findMood('make me something for driving at night')?.id).toBe('night-drive')
    expect(findMood("I'm heartbroken, play something")?.id).toBe('heartbroken')
    expect(findMood('song for the club at 2am')?.id).toBe('club-2am')
    expect(respondSong('something for my workout', undefined).edits[0]).toMatchObject({ type: 'new_song', genre: 'drum-and-bass' })
  })

  it('leaves edits to a loaded song alone', () => {
    const song = generateSong('post-punk', { seed: 1 })
    expect(findMood('make the chorus sad', true)).toBeUndefined()
    expect(findMood('make me a sad song', true)?.id).toBe('heartbroken')
    expect(respondSong('make a darkwave song', song).edits[0]).toMatchObject({ type: 'new_song', style: 'darkwave' })
  })

  it('every mood button prompt finds its mood', () => {
    for (const mood of MOODS) expect(findMood(`Make me something for this feeling: ${mood.label.toLowerCase()}`)?.id, mood.id).toBe(mood.id)
  })
})

describe('pick one', () => {
  it('gives two different versions for every question', () => {
    for (const genre of ['post-punk', 'darkwave', 'metal-death', 'reggaeton']) {
      const song = generateSong(genre, { seed: 4 })
      for (let turn = 0; turn < 9; turn += 1) {
        const choice = tasteChoice(song, turn)
        const { a, b } = tasteVersions(song, choice)
        expect(JSON.stringify(a), `${genre} ${choice.id}`).not.toBe(JSON.stringify(b))
        expect(songProblems(a)).toEqual([])
        expect(songProblems(b)).toEqual([])
      }
    }
  })

  it('never swaps the band on a metal kind', () => {
    const song = generateSong('metal-thrash', { seed: 4 })
    for (let turn = 0; turn < 9; turn += 1) expect(tasteChoice(song, turn).id).not.toBe('band')
  })
})
