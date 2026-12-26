// @vitest-environment node
import { expect, it } from 'vitest'
import { moveKey } from './stretch'

const RATE = 44100
/** Crossings of zero per second, halved: the pitch of a plain tone. */
const pitch = (samples: Float32Array) => { let count = 0; for (let i = 1; i < samples.length; i++) if (samples[i - 1] < 0 !== samples[i] < 0) count++; return (count / 2 / samples.length) * RATE }

it('moves the pitch and nothing else', async () => {
  // A tone that starts at exactly one second.
  const tone = Float32Array.from({ length: RATE * 3 }, (_, i) => (i < RATE ? 0 : 0.5 * Math.sin((2 * Math.PI * 440 * i) / RATE)))
  const [lower, right] = await moveKey([tone, tone], RATE, -12, false)
  expect(lower).toHaveLength(tone.length)
  expect(right).toHaveLength(tone.length)
  expect(pitch(lower.subarray(RATE * 1.5, RATE * 2.5))).toBeCloseTo(220, -1)
  const start = lower.findIndex((value) => Math.abs(value) > 0.25) / RATE
  expect(Math.abs(start - 1)).toBeLessThan(0.04)
}, 30_000)
