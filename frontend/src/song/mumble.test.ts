import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseDict } from '../lyrics/words'
import { findSyllables, mumbleToLines, wordsForPattern } from './mumble'

const dict = parseDict(readFileSync(resolve(process.cwd(), 'public/lyrics/words.txt'), 'utf8'))
const rate = 16000

/** A take of sung "da"s: a 200 Hz tone burst at each time, louder ones stressed. */
function take(bursts: { at: number; loud: number }[], seconds: number) {
  const samples = new Float32Array(Math.round(seconds * rate))
  for (const { at, loud } of bursts) {
    const start = Math.round(at * rate)
    const length = Math.round(0.16 * rate)
    for (let i = 0; i < length && start + i < samples.length; i++) {
      const envelope = Math.sin((Math.PI * i) / length)
      samples[start + i] += loud * envelope * Math.sin((2 * Math.PI * 200 * i) / rate)
    }
  }
  for (let i = 0; i < samples.length; i++) samples[i] += (Math.random() - 0.5) * 0.004
  return samples
}

describe('mumble to words', () => {
  const beat = 0.5 // 120 BPM
  const bursts = [
    { at: 0, loud: 0.4 }, { at: beat, loud: 0.9 }, { at: 2 * beat, loud: 0.4 }, { at: 3 * beat, loud: 0.9 },
    { at: 8 * beat, loud: 0.9 }, { at: 9 * beat, loud: 0.4 }, { at: 10 * beat, loud: 0.4 },
  ]
  it('finds each sung syllable and which ones were leaned on', () => {
    const heard = findSyllables(take(bursts, 7), rate)
    expect(heard).toHaveLength(7)
    expect(heard.map((syllable) => syllable.stressed)).toEqual([false, true, false, true, true, false, false])
    heard.forEach((syllable, index) => expect(syllable.time).toBeCloseTo(bursts[index].at, 1))
  })
  it('hears nothing in silence', () => {
    expect(findSyllables(new Float32Array(rate), rate)).toEqual([])
  })
  it('splits the take into the section lines', () => {
    const lines = mumbleToLines(findSyllables(take(bursts, 7), rate), { bpm: 120, beats: 16, lines: 2 })
    expect(lines.map((line) => line.pattern)).toEqual(['da DA da DA', 'DA da da'])
  })
  it('suggests real words with the same stress shape', () => {
    const slots = wordsForPattern([false, true, false, true], dict)
    expect(slots.length).toBeGreaterThan(0)
    for (const slot of slots) expect(slot.words.length).toBeGreaterThan(0)
    const trochee = wordsForPattern([true, false], dict)
    expect(trochee[0].shape).toBe('DA-da')
    expect(trochee[0].words.length).toBe(5)
  })
})
