import { describe, expect, it } from 'vitest'
import { driveShape } from '../audio/drive'
import { respondSong } from '../assistant/songBrain'
import { applyEdits } from './edit'
import { analyzeInstrumentFx, filter, guessDrive, toneFeatures } from './fxMatch'
import { generateSong } from './generate'

const sr = 44100

/** Plucked notes, a new one every half second, with a soft harmonic spectrum. */
function plucks(seconds: number, f0: number, gain = 0.6) {
  const out = new Float32Array(sr * seconds)
  for (let i = 0; i < out.length; i++) {
    const t = i / sr
    const f = f0 * [1, 1.5, 1.335, 1.122][Math.floor(t / 0.5) % 4]
    let v = 0
    for (let h = 1; h <= 8; h++) v += Math.sin(2 * Math.PI * f * h * t) / (h * h)
    out[i] = v * Math.exp(-(t % 0.5) * 6) * gain
  }
  return out
}

const drive = (signal: Float32Array, type: Parameters<typeof driveShape>[0], amount: number) => filter(signal.map((x) => driveShape(type, amount, x * 1.5)), sr, 'lowpass', 6000)
const guitar = (signal: Float32Array) => guessDrive(toneFeatures(signal, sr, 250, 4500), 'guitar')

describe('hearing distortion', () => {
  const clean = filter(plucks(8, 147), sr, 'lowpass', 6000)
  it('hears a clean guitar as clean', () => {
    expect(guitar(clean).type).toBeUndefined()
  })
  it('hears more drive as a harder type', () => {
    const order = ['tape', 'overdrive', 'distortion', 'fuzz']
    const gentle = guitar(drive(clean, 'tape', 0.5))
    const crunchy = guitar(drive(clean, 'distortion', 0.5))
    const wrecked = guitar(drive(clean, 'fuzz', 0.9))
    expect(gentle.type).toBe('tape')
    expect(order.indexOf(crunchy.type!)).toBeGreaterThan(order.indexOf(gentle.type!))
    expect(wrecked.type).toBe('fuzz')
    expect(wrecked.amount).toBeGreaterThan(crunchy.amount)
  })
  it('hears bitcrushing from the digital hash up top', () => {
    const crushed = plucks(8, 147).map((x) => driveShape('bitcrush', 0.5, x))
    expect(guitar(crushed).type).toBe('bitcrush')
  })
  it('hears a fuzz bass', () => {
    const bass = filter(plucks(8, 55).map((x) => driveShape('fuzz', 0.6, x * 1.5)), sr, 'lowpass', 1200)
    expect(guessDrive(toneFeatures(bass, sr, 40, 1200), 'bass').type).toBe('fuzz')
  })
})

describe('copying a song\'s instrument effects', () => {
  // A clean bass under a distorted, chorused (wide) guitar.
  const bass = plucks(10, 55, 0.5)
  const fuzz = drive(plucks(10, 196, 0.5), 'distortion', 0.8)
  const left = new Float32Array(bass.length)
  const right = new Float32Array(bass.length)
  for (let i = 0; i < bass.length; i++) {
    const wobble = Math.round(sr * 0.004 * (1 + Math.sin((2 * Math.PI * 0.8 * i) / sr)))
    left[i] = bass[i] + fuzz[i] * 0.6
    right[i] = bass[i] + (fuzz[i - wobble] ?? 0) * 0.6
  }

  it('reads the mix: driven wide guitars over a cleaner bass', () => {
    const match = analyzeInstrumentFx({ sampleRate: sr, channels: [left, right] })
    expect(match.usedStems).toBe(false)
    expect(['distortion', 'fuzz', 'overdrive']).toContain(match.parts.chords!.settings.driveType)
    expect(match.parts.chords!.settings.chorus as number).toBeGreaterThan(0.1)
    expect(match.parts.bass!.settings.drive as number).toBeLessThan(match.parts.chords!.settings.drive as number)
    expect(match.summary.join(' ')).toMatch(/Guitars\/keys: .*(distortion|fuzz|overdrive)/)
  })

  it('uses stems when it has them', () => {
    const mono = (signal: Float32Array) => ({ sampleRate: sr, channels: [signal] })
    const fuzzBass = filter(plucks(10, 55).map((x) => driveShape('fuzz', 0.8, x * 1.5)), sr, 'lowpass', 3000)
    const match = analyzeInstrumentFx({ sampleRate: sr, channels: [left, right] }, { bass: mono(fuzzBass), other: mono(filter(plucks(10, 196), sr, 'lowpass', 6000)) })
    expect(match.usedStems).toBe(true)
    expect(match.parts.bass!.settings.driveType).toBe('fuzz')
    expect(match.parts.chords!.settings.driveType).toBeUndefined()
  })

  it('turns into sound edits that change the song but not its notes', () => {
    const song = generateSong('post-punk', { seed: 3 })
    const match = analyzeInstrumentFx({ sampleRate: sr, channels: [left, right] })
    const next = applyEdits(song, match.edits).song
    expect(next.sections).toEqual(song.sections)
    expect(next.sounds.chords.driveType).toBe(match.parts.chords!.settings.driveType)
    expect(next.sounds.chords.chorus).toBeCloseTo(match.parts.chords!.settings.chorus as number)
  })

  it('refuses a clip that is too short', () => {
    expect(() => analyzeInstrumentFx({ sampleRate: sr, channels: [new Float32Array(sr * 2)] })).toThrow(/too short/)
  })
})

describe('asking Fret', () => {
  it.each([
    'can you mimic effects from other songs by listening?',
    'copy the guitar tone from a song I like',
    'match the bass sound of this track',
    'steal the distortion from this song',
  ])('"%s" opens the listener for effects', (text) => {
    expect(respondSong(text, generateSong('punk', { seed: 1 })).listen?.fx).toBe(true)
  })
  it('leaves vocal effects to the Studio', () => {
    expect(respondSong('copy the vocal effects from this song', generateSong('punk', { seed: 1 })).listen?.fx).toBeFalsy()
  })
})
