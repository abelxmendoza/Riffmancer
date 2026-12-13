import { describe, expect, it } from 'vitest'
import { DEFAULT_PATCH, getGenre } from '../beatmaker/genres'
import { driveSettings } from '../beatmaker/engine/SynthChannel'
import { respondSong } from '../assistant/songBrain'
import { applyEdits } from '../song/edit'
import { bassVariantsFor, generateSong } from '../song/generate'
import { applyPatchSettings, designPatch, parseSoundRequests } from '../song/sound'
import { DRIVE_TYPES, driveCurve, driveShape, driveToneHz } from './drive'

describe('distortion shapes', () => {
  it('stay in range, pass silence and keep the sign of the input', () => {
    for (const type of DRIVE_TYPES) {
      for (const amount of [0.1, 0.5, 1]) {
        const curve = driveCurve(type, amount, 257)
        expect(Math.max(...curve.map(Math.abs))).toBeLessThanOrEqual(1.0001)
        expect(Math.abs(curve[128])).toBeLessThan(0.02)
        expect(curve[256]).toBeGreaterThan(0)
        expect(curve[0]).toBeLessThan(0)
      }
    }
  })

  it('each type has its own character', () => {
    // More drive squashes a quiet signal up harder.
    expect(driveShape('overdrive', 0.9, 0.2)).toBeGreaterThan(driveShape('overdrive', 0.1, 0.2))
    // Fuzz is lopsided; overdrive is symmetric.
    expect(Math.abs(driveShape('fuzz', 0.6, 0.5) + driveShape('fuzz', 0.6, -0.5))).toBeGreaterThan(0.05)
    expect(driveShape('overdrive', 0.6, 0.5) + driveShape('overdrive', 0.6, -0.5)).toBeCloseTo(0)
    // Bitcrush steps: two nearby inputs land on the same level when heavily crushed.
    expect(driveShape('bitcrush', 1, 0.3)).toBe(driveShape('bitcrush', 1, 0.35))
    // Tape is gentler than a cranked overdrive.
    expect(driveShape('tape', 1, 0.3)).toBeLessThan(driveShape('overdrive', 1, 0.3))
    expect(driveToneHz(0)).toBeCloseTo(700)
    expect(driveToneHz(1)).toBeCloseTo(16000)
  })

  it('recordings get less drive unless a type was chosen on purpose', () => {
    expect(driveSettings({ ...DEFAULT_PATCH, drive: 0.1 }, 0.45).amount).toBe(0)
    expect(driveSettings({ ...DEFAULT_PATCH, drive: 0.4 }, 0.45).amount).toBeCloseTo(0.18)
    expect(driveSettings({ ...DEFAULT_PATCH, drive: 0.4, driveType: 'fuzz' }, 0.45).amount).toBeCloseTo(0.3)
  })
})

describe('post punk bass', () => {
  it('is a picked bass guitar up the neck with chorus and blended overdrive', () => {
    const designed = designPatch('post punk bass', DEFAULT_PATCH, 'bass')!
    expect(designed.label).toMatch(/post punk bass/)
    expect(designed.patch).toMatchObject({ sample: 'electric_bass_pick', octave: 0, driveType: 'overdrive', driveMix: 0.55 })
    expect(designed.patch.chorus).toBeGreaterThan(0.3)
    expect(getGenre('post-punk').sounds.bass.sample).toBe('electric_bass_pick')
  })

  it('reads plain words for the type of distortion', () => {
    expect(designPatch('fuzzy bass', DEFAULT_PATCH, 'bass')!.patch.driveType).toBe('fuzz')
    expect(designPatch('post punk bass, bitcrushed', DEFAULT_PATCH, 'bass')!.patch.driveType).toBe('bitcrush')
    expect(designPatch('post punk bass, tape saturated', DEFAULT_PATCH, 'bass')!.patch.driveType).toBe('tape')
    expect(designPatch('bass guitar, crunchy', DEFAULT_PATCH, 'bass')!.patch.driveType).toBe('overdrive')
    const clean = designPatch('post punk bass, clean', DEFAULT_PATCH, 'bass')!.patch
    expect(clean.drive).toBe(0)
    expect(clean.driveType).toBeUndefined()
    expect(designPatch('distorted bass, parallel', DEFAULT_PATCH, 'bass')!.patch.driveMix).toBe(0.5)
    expect(parseSoundRequests('a melodic chorused bass up front')[0]?.instrument).toBe('post punk bass')
  })

  it('takes exact settings from the live AI', () => {
    const next = applyPatchSettings(DEFAULT_PATCH, { driveType: 'fuzz', driveTone: 3, driveMix: 0.4, drive: 0.6 })
    expect(next).toMatchObject({ driveType: 'fuzz', driveTone: 1, driveMix: 0.4, drive: 0.6 })
    expect(applyPatchSettings(DEFAULT_PATCH, { driveType: 'laser' }).driveType).toBeUndefined()
  })

  it('writes melodic post punk bass lines when asked for a new one', () => {
    expect(bassVariantsFor('post-punk').every((line) => line.length === 16 && line.includes('8'))).toBe(true)
    const song = generateSong('post-punk', { seed: 3 })
    const reply = respondSong('new bass line', song)
    const next = applyEdits(song, reply.edits ?? []).song
    expect(next.sections.every((section) => bassVariantsFor('post-punk').includes(section.bass) || section.bass.startsWith('R---'))).toBe(true)
  })

  it('Fret puts fuzz on the bass and a post punk bass in on request', () => {
    const song = generateSong('metal', { seed: 2 })
    const fuzz = applyEdits(song, respondSong('fuzz on the bass', song).edits ?? []).song
    expect(fuzz.sounds.bass.driveType).toBe('fuzz')
    const pp = applyEdits(song, respondSong('give me a post punk bass', song).edits ?? []).song
    expect(pp.sounds.bass.sample).toBe('electric_bass_pick')
  })
})
