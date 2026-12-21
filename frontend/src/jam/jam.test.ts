import { describe, expect, it } from 'vitest'
import { getGenre } from '../beatmaker/genres'
import { barRoots, estimateDownbeat, estimateKey, estimateTempo, energyOf, harmonyFor, learnGroove, loopOf } from './groove'
import { NoteListener, type JamNote } from './listen'
import { JamTicker, partsFor, type JamPlan } from './ticker'

const RATE = 22050
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

/** A plucked bass: each note starts loud and dies away, with silence between notes. */
function pluck(notes: { time: number; midi: number }[], seconds: number) {
  const out = new Float32Array(Math.ceil(seconds * RATE))
  for (const note of notes) {
    const start = Math.round(note.time * RATE)
    const f = hz(note.midi)
    const next = notes.find((other) => other.time > note.time)?.time ?? note.time + 0.25
    for (let i = 0; i < Math.min(RATE * 0.25, (next - note.time) * RATE) && start + i < out.length; i++) {
      const t = i / RATE
      const env = Math.min(1, t / 0.003) * Math.exp(-t / 0.12)
      out[start + i] += 0.4 * env * (Math.sin(2 * Math.PI * f * t) + 0.5 * Math.sin(4 * Math.PI * f * t))
    }
  }
  return out
}

/** Eighth-note bass riff at `bpm`: two bars of E, two of C (E minor, post punk). */
function riff(bpm: number, start = 0.5, loops = 2) {
  const eighth = 30 / bpm
  const notes: { time: number; midi: number }[] = []
  for (let loop = 0; loop < loops; loop++) {
    for (let bar = 0; bar < 4; bar++) {
      const root = bar < 2 ? 40 : 36
      for (let step = 0; step < 8; step++) notes.push({ time: start + (loop * 4 + bar) * 8 * eighth + step * eighth, midi: step === 7 ? root + 7 : root })
    }
  }
  return notes
}

function listen(samples: Float32Array) {
  const listener = new NoteListener(RATE, 'bass')
  const heard: JamNote[] = []
  for (let at = 0; at < samples.length; at += 128) heard.push(...listener.feed(samples.subarray(at, at + 128), at))
  return heard
}

describe('hearing notes', () => {
  it('finds where bass notes start and what they are', () => {
    const played = riff(140, 0.5, 1).slice(0, 12)
    const heard = listen(pluck(played, 4))
    expect(heard.length).toBe(played.length)
    heard.forEach((note, index) => {
      expect(Math.abs(note.time - played[index].time)).toBeLessThan(0.02)
      expect(note.midi).toBe(played[index].midi)
    })
  })
})

describe('learning the groove', () => {
  it('finds the tempo from the gaps, preferring the genre speed', () => {
    const times = riff(140).map((note) => note.time)
    expect(estimateTempo(times, 142).bpm).toBeCloseTo(140, 0)
    // Quarter notes at 100 read as 100, not 200 or 50, near a 110 genre.
    const quarters = Array.from({ length: 12 }, (_, index) => index * 0.6)
    expect(estimateTempo(quarters, 110).bpm).toBeCloseTo(100, 0)
  })

  it('finds the downbeat, key, bar roots and loop', () => {
    const notes = riff(140).map((note) => ({ ...note, velocity: 0.8 }))
    const downbeat = estimateDownbeat(notes.map((note) => note.time), 140)
    expect(downbeat).toBeCloseTo(0.5, 2)
    expect(estimateKey(notes, getGenre('post-punk'))).toEqual({ root: 4, scale: 'minor' })
    const roots = barRoots(notes, downbeat, 140, 8)
    expect(roots).toEqual([4, 4, 0, 0, 4, 4, 0, 0])
    expect(loopOf(roots)).toEqual([4, 4, 0, 0])
    expect(loopOf([7, undefined, 7, 7])).toEqual([7])
  })

  it('learns it all from audio', () => {
    const heard = listen(pluck(riff(140), 8))
    const groove = learnGroove(heard, getGenre('post-punk'))!
    expect(groove.bpm).toBeCloseTo(140, 0)
    expect(groove.roots).toEqual([4, 4, 0, 0])
    expect(groove.key.root).toBe(4)
  })

  it('waits until it has heard enough', () => {
    expect(learnGroove(riff(140).slice(0, 5).map((note) => ({ ...note, velocity: 1 })), getGenre('post-punk'))).toBeUndefined()
  })

  it('builds chords in key on your roots', () => {
    const key = { root: 4, scale: 'minor' as const }
    expect(harmonyFor(4, key)).toEqual({ root: 4, scale: 'minor', degree: 1 })
    expect(harmonyFor(0, key)).toEqual({ root: 0, scale: 'major', degree: 1 })
    // F isn't in E minor: still a chord on F.
    expect(harmonyFor(5, key).root).toBe(5)
  })

  it('hears how hard you play', () => {
    const calm = [0, 1, 2, 3].map((time) => ({ time, velocity: 0.3 }))
    const busy = Array.from({ length: 32 }, (_, index) => ({ time: index * 0.12, velocity: 1 }))
    expect(energyOf(calm, 120)).toBe(0)
    expect(energyOf(busy, 120)).toBe(2)
  })
})

describe('the jam band', () => {
  const plan = (energy: 0 | 1 | 2): JamPlan => ({ genre: getGenre('post-punk'), key: { root: 4, scale: 'minor' }, roots: [4, 0], parts: partsFor('bass', { drums: true, harmony: true }), energy })

  it('leaves your part to you', () => {
    expect(partsFor('bass', { drums: true, harmony: true })).toEqual({ drums: true, bass: false, chords: true })
    expect(partsFor('guitar', { drums: true, harmony: true })).toEqual({ drums: true, bass: true, chords: false })
    expect(partsFor('bass', { drums: true, harmony: false })).toEqual({ drums: true, bass: false, chords: false })
  })

  it('plays drums and chords on your roots, bar by bar', () => {
    const ticker = new JamTicker(() => plan(1))
    const bars: number[][] = []
    for (let step = 0; step < 32; step++) {
      const tick = ticker.tick()
      expect(tick.events.some((event) => event.part === 'bass')).toBe(false)
      const chord = tick.events.find((event) => event.part === 'chords')
      if (chord && chord.part === 'chords') (bars[tick.bar] ??= []).push(chord.notes[0] % 12)
    }
    expect(bars[0][0]).toBe(4)
    expect(bars[1][0]).toBe(0)
    // Starts with a crash.
    const first = new JamTicker(() => plan(1)).tick()
    expect(first.events.some((event) => event.part === 'drums' && event.voice === 'crash')).toBe(true)
  })

  it('fills into the loop when you dig in', () => {
    const ticker = new JamTicker(() => plan(2))
    const fills = Array.from({ length: 32 }, () => ticker.tick().fill)
    expect(fills.slice(0, 16).some(Boolean)).toBe(false)
    expect(fills.slice(16).every(Boolean)).toBe(true)
  })
})

describe('asking Fret to jam', async () => {
  const { parseJamAsk } = await import('./words')
  const { respond } = await import('../assistant/engine')
  it('understands jam requests', () => {
    expect(parseJamAsk('jam with me')).toEqual({ type: 'start', instrument: undefined, genre: undefined })
    expect(parseJamAsk("i'll play bass give me drums and guitar lets jam")).toMatchObject({ type: 'start', instrument: 'bass' })
    expect(parseJamAsk('jam metal with my guitar drums only')).toMatchObject({ instrument: 'guitar', genre: 'metal', drums: true, harmony: false })
    expect(parseJamAsk('stop the jam')).toEqual({ type: 'stop' })
    expect(parseJamAsk('listen again', true)).toEqual({ type: 'again' })
    expect(parseJamAsk('make a metal song')).toBeUndefined()
  })
  it('opens the Riff Lab from anywhere', () => {
    const reply = respond('can you jam with me on bass', { route: 'create' } as Parameters<typeof respond>[1])
    expect(reply.navigate).toBe('riff')
    expect(reply.jam).toMatchObject({ type: 'start', instrument: 'bass' })
  })
})

describe('loop lengths', () => {
  it('waits for a 4th bar rather than guessing a 3-bar loop', () => {
    expect(loopOf([4, 4, 0])).toBeUndefined()
    expect(loopOf([4, 4, 0, 0])).toEqual([4, 4, 0, 0])
  })
  it('steady 8ths are normal, 16ths are digging in', () => {
    const eighths = Array.from({ length: 16 }, (_, index) => ({ time: index * (30 / 140), velocity: 0.9 }))
    const sixteenths = Array.from({ length: 32 }, (_, index) => ({ time: index * (15 / 140), velocity: 0.9 }))
    expect(energyOf(eighths, 140)).toBe(1)
    expect(energyOf(sixteenths, 140)).toBe(2)
  })
})
