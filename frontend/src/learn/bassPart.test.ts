import { describe, expect, it } from 'vitest'
import { generateSong } from '../song/generate'
import { GENRES } from '../beatmaker/genres'
import { getTuning } from '../riff/tab'
import { absoluteStep, assignFingers, learnPart, notesAround, simplify, songBassNotes, suggestBassTuning } from './bassPart'

const song = generateSong('post-punk', { seed: 7 })

describe('the bass part of a song', () => {
  it('lists the bass notes from bar 1, one at a time', () => {
    const notes = songBassNotes(song)
    expect(notes.length).toBeGreaterThan(20)
    notes.forEach((note, index) => {
      const next = notes[index + 1]
      if (next) expect(note.step + note.length).toBeLessThanOrEqual(next.step)
    })
  })

  it('makes easier versions that are subsets in time', () => {
    const full = songBassNotes(song)
    const easy = simplify(full, 'easy')
    const medium = simplify(full, 'medium')
    expect(easy.length).toBeLessThan(medium.length + 1)
    expect(medium.length).toBeLessThanOrEqual(full.length)
    expect(easy.every((note) => note.step % 8 === 0 && note.length === 8)).toBe(true)
    expect(medium.every((note) => note.step % 2 === 0)).toBe(true)
  })

  it('puts every note of every genre on a real fret of the bass', () => {
    for (const genre of GENRES) {
      const tuning = getTuning('bass')
      const part = learnPart(generateSong(genre.id, { seed: 3 }), 'full', 'bass')
      expect(part.notes.length, genre.id).toBeGreaterThan(0)
      for (const note of part.notes) {
        expect(note.fret).toBeGreaterThanOrEqual(0)
        expect(note.fret).toBeLessThanOrEqual(tuning.frets)
        expect(tuning.strings[note.string] + note.fret).toBe(note.midi)
        expect(note.finger).toBeGreaterThanOrEqual(0)
        expect(note.finger).toBeLessThanOrEqual(4)
      }
    }
  })

  it('keeps the easy line in one hand position more than the full one', () => {
    const jumps = (difficulty: 'easy' | 'full') => {
      const notes = learnPart(song, difficulty, 'bass').notes.filter((note) => note.fret > 0)
      return notes.slice(1).reduce((sum, note, index) => sum + Math.abs(note.fret - notes[index].fret), 0) / Math.max(1, notes.length - 1)
    }
    expect(jumps('easy')).toBeLessThanOrEqual(jumps('full') + 1)
  })

  it('uses one finger per fret and moves the hand only when it must', () => {
    const places = [3, 5, 6, 0, 7, 10, 8].map((fret, step) => ({ step, length: 1, string: 0, fret, midi: 28 + fret }))
    expect(assignFingers(places)).toEqual([1, 3, 4, 0, 4, 4, 2])
  })

  it('finds the sounding and next note at a step', () => {
    const part = learnPart(song, 'full', 'bass')
    const first = part.notes[0]
    const around = notesAround(part.notes, first.step)
    expect(around.now).toEqual(first)
    expect(around.next?.step).toBeGreaterThan(first.step)
    expect(absoluteStep(song, { sectionIndex: 1, barInSection: 2, step: 3 })).toBe((song.sections[0].bars + 2) * 16 + 3)
  })

  it('suggests a tuning that reaches the lowest note', () => {
    const lowest = Math.min(...songBassNotes(song).map((note) => note.midi))
    expect(getTuning(suggestBassTuning(song)).strings[0]).toBeLessThanOrEqual(lowest)
  })
})

import { LEARN } from './words'
import { respondSong } from '../assistant/songBrain'
describe('asking Fret to learn the song', () => {
  it('opens Learn for the song, not the Riff Lab', () => {
    for (const ask of ['teach me the bass', 'how do I play this on bass', 'show me how to play the bassline', 'bass tabs for this song', 'tabs for this song']) {
      expect(LEARN.test(ask.toLowerCase()), ask).toBe(true)
      expect(respondSong(ask, song).learn, ask).toBe(true)
    }
    for (const ask of ['make a punk song', 'record my bass riff', 'tab my guitar riff', 'make the bass heavier']) expect(respondSong(ask, song).learn, ask).toBeFalsy()
  })
})

describe('playable bass lines', () => {
  it('keeps Easy and Medium within a hand position on every bass, for every genre', () => {
    for (const genre of GENRES) {
      for (const seed of [1, 2]) {
        const tune = generateSong(genre.id, { seed })
        for (const tuningId of ['bass', 'bass-five']) {
          for (const level of ['easy', 'medium'] as const) {
            const part = learnPart(tune, level, tuningId)
            const tuning = getTuning(tuningId)
            part.notes.forEach((note) => { expect(note.fret).toBeGreaterThanOrEqual(0); expect(note.fret).toBeLessThanOrEqual(tuning.frets) })
            expect(part.hard, `${genre.id} ${seed} ${tuningId} ${level}`).toEqual([])
          }
        }
      }
    }
  })
})
