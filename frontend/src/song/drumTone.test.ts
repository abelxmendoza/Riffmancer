import { describe, expect, it } from 'vitest'
import { closestBassRig, matchDrumTone } from './drumTone'

const RATE = 22050

/** Four bars of kick and snare: the kick at `kickHz`, ringing `kickRing` seconds. */
function drums(kickHz: number, kickRing: number, snareRing: number) {
  const step = (60 / 110 / 4) * RATE
  const out = new Float32Array(Math.ceil(step * 64 + RATE))
  let seed = 9
  const noise = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647) * 2 - 1 }
  for (let bar = 0; bar < 4; bar++) {
    for (const at of [0, 8]) {
      const start = Math.round((bar * 16 + at) * step)
      for (let i = 0; i < kickRing * RATE * 2 && start + i < out.length; i++) out[start + i] += 0.9 * Math.exp(-i / (kickRing * RATE / 2.3)) * Math.sin(2 * Math.PI * kickHz * (i / RATE))
    }
    for (const at of [4, 12]) {
      const start = Math.round((bar * 16 + at) * step)
      for (let i = 0; i < snareRing * RATE * 2 && start + i < out.length; i++) out[start + i] += 0.5 * Math.exp(-i / (snareRing * RATE / 2.3)) * noise()
    }
  }
  return out
}

describe('copying a drum tone', () => {
  it('hears the kick pitch and length and the snare length', () => {
    const boomy = matchDrumTone(drums(45, 0.6, 0.3), RATE, true)!
    const tight = matchDrumTone(drums(65, 0.15, 0.08), RATE, true)!
    expect(Math.abs(boomy.settings.kickPitch - 45)).toBeLessThanOrEqual(6)
    expect(Math.abs(tight.settings.kickPitch - 65)).toBeLessThanOrEqual(6)
    expect(boomy.settings.kickDecay).toBeGreaterThan(tight.settings.kickDecay)
    expect(boomy.settings.snareDecay).toBeGreaterThan(tight.settings.snareDecay)
    expect(boomy.readings.join(' ')).toMatch(/kick/)
  })
  it('picks the closest bass rig from the bass effects', () => {
    expect(closestBassRig({ settings: { drive: 0.7, driveType: 'fuzz', cutoff: 1500 }, readings: [], confidence: 'low' })).toEqual({ model: 'p-style', amp: 'fuzz' })
    expect(closestBassRig({ settings: { drive: 0.6, driveType: 'distortion', cutoff: 3500 }, readings: [], confidence: 'low' })).toEqual({ model: 'active-five', amp: 'grind' })
    expect(closestBassRig({ settings: { drive: 0.05, chorus: 0.4, cutoff: 2000 }, readings: [], confidence: 'low' }, 'post-punk')).toEqual({ model: 'p-style', amp: 'sub' })
  })
})
