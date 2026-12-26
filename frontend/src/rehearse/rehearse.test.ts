import { describe, expect, it } from 'vitest'
import { getTuning } from '../riff/tab'
import { findDownbeat, HOP, onsetBands, stepOf, trackBeats } from './beats'
import { readDrums } from './drums'
import { drumPaper, keyText, tabPaper, type PaperInfo } from './paper'
import { checkOctaves, cleanBass, cleanChords, nextString, onTheNeck, partOf, type TimedNote } from './parts'
import { playingSeconds, threeTracks } from './stems'

const note = (start: number, midi: number, velocity = 0.6, length = 0.2): TimedNote => ({ start, end: start + length, midi, velocity })
const RATE = 22050

/** Kick on every beat, snare on two and four, hats on eighths, at a tempo that isn't a round number of samples. */
function beat(bpm: number, bars: number) {
  const gap = 60 / bpm
  const out = new Float32Array(Math.ceil((bars * 4 * gap + 1) * RATE))
  let seed = 3
  const noise = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647) * 2 - 1 }
  const add = (time: number, length: number, sound: (t: number) => number) => { const from = Math.round(time * RATE); for (let i = 0; i < length * RATE; i++) out[from + i] += sound(i / RATE) }
  for (let b = 0; b < bars * 4; b++) {
    add(b * gap, 0.15, (t) => 0.7 * Math.sin(2 * Math.PI * 55 * t) * Math.exp(-t * 18) + 0.15 * Math.sin(2 * Math.PI * 300 * t) * Math.exp(-t * 25))
    if (b % 2) add(b * gap, 0.15, (t) => 0.45 * noise() * Math.exp(-t * 16))
    for (const half of [0, 0.5]) add((b + half) * gap, 0.03, (t) => { const n = noise(); return 0.05 * n * Math.exp(-t * 90) })
  }
  return out
}

describe('parts', () => {
  it('knows instruments from Suno stem names, and leaves voices out', () => {
    expect(partOf('3 Bass.wav')).toMatchObject({ name: 'Bass', kind: 'bass' })
    expect(partOf('7 Synth.wav')).toMatchObject({ name: 'Synth', kind: 'keys' })
    expect(partOf('0 Lead Vocals.wav')).toBeUndefined()
    expect(partOf('__MACOSX/3 Bass.wav')).toBeUndefined()
  })
  it('folds a bass note’s overtones into one note, even with the bottom missing', () => {
    expect(cleanBass([note(1, 34), note(1.01, 46), note(1.02, 53)]).map((n) => n.midi)).toEqual([34])
    expect(cleanBass([note(1, 46), note(1.01, 53)]).map((n) => n.midi)).toEqual([34])
  })
  it('hears which octave a bass note was really in', () => {
    const pluck = (midi: number, loud: number[]) => { const out = new Float32Array(RATE), pitch = 440 * 2 ** ((midi - 69) / 12); for (let i = 0; i < out.length; i++) for (const [n, level] of loud.entries()) out[i] += 0.2 * level * Math.sin((2 * Math.PI * pitch * (n + 1) * i) / RATE); return out }
    // A low D with a weak bottom, written an octave high, comes down. A real higher D stays.
    expect(checkOctaves([note(0.2, 38)], pluck(26, [0.3, 1, 0.5, 0.4, 0.3]), RATE)[0].midi).toBe(26)
    expect(checkOctaves([note(0.2, 38)], pluck(38, [1, 0.6, 0.4, 0.3]), RATE)[0].midi).toBe(38)
    expect(checkOctaves([{ ...note(0.2, 38), pinned: true }], pluck(26, [0.3, 1, 0.5]), RATE)[0].midi).toBe(38)
  })
  it('keeps chords and drops blips', () => {
    expect(cleanChords([note(1, 50), note(1.01, 57), note(1.01, 62, 0.3), note(2, 60, 0.6, 0.03)], 6).map((n) => n.midi)).toEqual([50, 57])
  })
  it('puts notes on the neck, and respects a string the player picked', () => {
    const tuning = getTuning('bass')
    const [first] = onTheNeck([note(1, 38)], tuning)
    expect(tuning.strings[first.string] + first.fret).toBe(38)
    const other = nextString(first, tuning)!
    expect(onTheNeck([{ ...note(1, 38), string: other, pinned: true }], tuning)[0].string).toBe(other)
  })
})

describe('beats and drums', () => {
  const samples = beat(121.7, 24)
  const bands = onsetBands(samples, RATE)
  const beats = trackBeats(bands.low.map((value, i) => value + bands.mid[i] + bands.high[i]), 120)
  const hits = readDrums(samples, RATE)
  it('stays on the beat to the end of the song', () => {
    const gap = 60 / 121.7
    for (const time of beats.slice(-8)) expect(Math.abs(time / gap - Math.round(time / gap)) * gap).toBeLessThan(HOP * 3)
  })
  it('hears kick, snare and hats where they are, and finds the one', () => {
    const snares = hits.filter((hit) => hit.drum === 'snare').map((hit) => hit.time)
    const downbeat = findDownbeat(beats, bands.low, [], snares)
    const steps = snares.map((time) => ((stepOf(time, beats, downbeat) % 16) + 16) % 16)
    expect(steps.filter((step) => step === 4 || step === 12).length / steps.length).toBeGreaterThan(0.9)
    expect(hits.filter((hit) => hit.drum === 'kick').length).toBeGreaterThan(80)
  })
})

describe('paper', () => {
  const info: PaperInfo = { title: 'Song', part: 'Bass', bpm: 120, key: keyText(10, 'major'), beats: Array.from({ length: 17 }, (_, i) => i * 0.5), downbeat: 0, sections: [{ name: 'Verse', time: 0 }, { name: 'Chorus', time: 4 }] }
  it('writes tab in bars under section names, and says it is an estimate', () => {
    const text = tabPaper(info, onTheNeck([note(0, 33), note(4, 36)], getTuning('bass')), getTuning('bass'))
    expect(text).toContain('[Verse]')
    expect(text).toContain('[Chorus]')
    expect(text).toContain('B♭ major')
    expect(text).toMatch(/by ear/)
  })
  it('writes a drum grid', () => {
    expect(drumPaper(info, [{ time: 0, drum: 'kick' }, { time: 0.5, drum: 'snare' }])).toContain('Kick |o---')
  })
})

describe('stems', () => {
  it('tells a silent stem from a playing one', () => {
    expect(playingSeconds(new Float32Array(RATE * 3), RATE)).toBe(0)
    expect(playingSeconds(new Float32Array(RATE * 3).fill(0.1), RATE)).toBe(3)
  })
  it('packs three tracks into one file', async () => {
    const file = threeTracks([new Float32Array(10), new Float32Array(12), new Float32Array(8)], 44100)
    expect(file.size).toBe(44 + 12 * 3 * 2)
  })
})

describe('songId', () => {
  const song = (value: number) => new File([new Uint8Array(200_000).fill(value)], 'bass.wav')
  it('tells apart two songs whose files are the same size', async () => {
    const { songId } = await import('./store')
    expect(await songId([song(1)])).not.toBe(await songId([song(2)]))
    expect(await songId([song(1)])).toBe(await songId([song(1)]))
  })
})
