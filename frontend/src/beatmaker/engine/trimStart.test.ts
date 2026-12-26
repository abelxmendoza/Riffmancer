import { expect, it } from 'vitest'
import { silentStart } from './trimStart'

const note = (silence: number) => Float32Array.from({ length: 44100 }, (_, i) => (i < silence * 44100 ? 0.001 : Math.sin(i / 20)))

it('finds the silence before a recorded note', () => {
  expect(silentStart(note(0.03), 44100)).toBeCloseTo(0.029, 2)
  expect(silentStart(note(0), 44100)).toBeLessThan(0.002)
  expect(silentStart(new Float32Array(100), 44100)).toBe(0)
  expect(silentStart(note(0.4), 44100)).toBe(0.1)
})
