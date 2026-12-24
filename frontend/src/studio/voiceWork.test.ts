import { describe, expect, it } from 'vitest'
import { matchSinger, voicePrint } from './analysis/singerMatch'
import { denoise } from './denoise'
import { NATURAL } from './presets'
import { sanitizeChain } from './vocalSound'

const RATE = 24000
let seed = 9
const noise = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647) * 2 - 1 }
/** Sung phrases with rests between them. */
const voice = Float32Array.from({ length: RATE * 6 }, (_, i) => { const t = i / RATE; if (t % 2 > 1.3) return 0; let y = 0; for (let h = 1; h < 20; h++) y += Math.sin(2 * Math.PI * 180 * h * t) / h; return y * 0.12 })
const power = (samples: Float32Array, from: number, to: number) => { let sum = 0; for (let i = from * RATE; i < to * RATE; i++) sum += samples[Math.floor(i)] ** 2; return 10 * Math.log10(sum / ((to - from) * RATE) + 1e-12) }

describe('denoise', () => {
  const noisy = voice.map((value) => value + noise() * 0.01)
  const clean = denoise(noisy, RATE)
  it('quiets the rests a lot and the singing hardly at all', () => {
    expect(power(noisy, 1.5, 1.9) - power(clean, 1.5, 1.9)).toBeGreaterThan(12)
    expect(Math.abs(power(noisy, 0.3, 1.2) - power(clean, 0.3, 1.2))).toBeLessThan(1)
  })
  it('leaves a take too short to judge alone', () => {
    const short = noisy.slice(0, 5000)
    expect([...denoise(short, RATE)]).toEqual([...short])
  })
})

describe('matchSinger', () => {
  /** Stands in for the effects: a darker or brighter voice, set by the top bands of the matching EQ. */
  const dull = (samples: Float32Array, amount: number) => { let low = 0; const keep = 10 ** (amount / 20); return samples.map((value) => { low += 0.2 * (value - low); return low + (value - low) * keep }) }
  it('moves a dull voice toward a bright one and never makes it worse', async () => {
    const original = voicePrint(voice, RATE)
    const match = await matchSinger(original, NATURAL, RATE, async (chain) => dull(voice, -14 + (chain.match ? (chain.match[5] + chain.match[6]) / 2 : 0)))
    expect(match.after).toBeLessThan(match.before * 0.6)
    expect(match.chain.match).toHaveLength(8)
  })
  it('keeps the matching EQ within limits when a chain is cleaned up', () => {
    expect(sanitizeChain({ match: [99, -99, 0, 0, 0, 0, 0, NaN] }).match).toEqual([12, -14, 0, 0, 0, 0, 0, 0])
    expect(sanitizeChain({ match: [1, 2] as never }).match).toBeUndefined()
  })
})
