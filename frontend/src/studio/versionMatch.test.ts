import { describe, expect, it } from 'vitest'
import { compareVersions, describeCheck } from './versionMatch'

const RATE = 8000

/** A beat with hits at the given times, seconds long. */
function beat(seconds: number, hitTimes: number[]): Float32Array {
  const out = new Float32Array(seconds * RATE)
  let seed = 7
  const noise = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5 }
  for (let i = 0; i < out.length; i++) out[i] = noise() * 0.01
  for (const time of hitTimes) {
    const start = Math.round(time * RATE)
    for (let i = 0; i < 400 && start + i < out.length; i++) out[start + i] += Math.exp(-i / 80) * (noise() + 0.6)
  }
  return out
}

/** Hits at uneven gaps, like a real drum part with fills. */
function hits(seconds: number, seed: number, stretch = 1): number[] {
  const times: number[] = []
  let at = 0.3
  let state = seed
  while (at < seconds - 0.5) {
    times.push(at)
    state = (state * 48271) % 2147483647
    at += (0.25 + (state % 1000) / 2000) * stretch
  }
  return times
}

describe('compareVersions', () => {
  it('says the same version lines up', () => {
    const times = hits(120, 11)
    const check = compareVersions(beat(120, times), RATE, beat(120, times), RATE)
    expect(check.same).toBe(true)
    expect(describeCheck(check)).toMatch(/Same version/)
  })

  it('catches another version with its own hits', () => {
    const check = compareVersions(beat(120, hits(120, 11)), RATE, beat(120, hits(120, 99)), RATE)
    expect(check.same).toBe(false)
    expect(describeCheck(check)).toMatch(/other version/)
  })

  it('catches the same part drifting off over time', () => {
    const times = hits(120, 11)
    const drifted = times.map((time) => time * 1.01)
    expect(compareVersions(beat(120, times), RATE, beat(120, drifted), RATE).same).toBe(false)
  })

  it('refuses files too short to judge', () => {
    expect(compareVersions(new Float32Array(RATE), RATE, new Float32Array(RATE), RATE).same).toBe(false)
  })
})
