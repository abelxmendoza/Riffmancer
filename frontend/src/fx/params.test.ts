import { describe, expect, it } from 'vitest'
import {
  ACID_EBM,
  ACID_OFF,
  clampAcid,
  clampDrive,
  clampGatedReverb,
  DRIVE_INDUSTRIAL_BASS,
  GATED_REVERB_BATCAVE,
} from './params'

describe('fx params', () => {
  it('presets sit inside their clamp ranges', () => {
    expect(clampAcid(ACID_EBM)).toEqual(ACID_EBM)
    expect(clampAcid(ACID_OFF)).toEqual(ACID_OFF)
    expect(clampGatedReverb(GATED_REVERB_BATCAVE)).toEqual(GATED_REVERB_BATCAVE)
    expect(clampDrive(DRIVE_INDUSTRIAL_BASS)).toEqual(DRIVE_INDUSTRIAL_BASS)
  })

  it('clamps out-of-range and non-finite values', () => {
    const acid = clampAcid({ amount: 5, cutoff: Number.NaN, resonance: 99, envOctaves: -1, saturation: 2 })
    expect(acid.amount).toBe(1)
    expect(acid.cutoff).toBe(60)
    expect(acid.resonance).toBe(20)
    expect(acid.envOctaves).toBe(0)
    expect(acid.saturation).toBe(1)
    expect(clampDrive({ amount: 0.5, blend: 2, tightenHz: 10, cabHz: 99999 }).cabHz).toBe(12000)
    expect(clampGatedReverb({ amount: 0.5, decay: 99, thresholdDb: 0, preDelayMs: -5 }).thresholdDb).toBe(-6)
  })

  it('industrial bass keeps a parallel dry path for low end', () => {
    expect(DRIVE_INDUSTRIAL_BASS.blend).toBeLessThan(1)
    expect(DRIVE_INDUSTRIAL_BASS.tightenHz).toBeGreaterThan(80)
  })
})
