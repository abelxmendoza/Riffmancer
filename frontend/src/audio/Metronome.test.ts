import { describe, expect, it, vi } from 'vitest'
import { PracticeMetronome } from './Metronome'

describe('PracticeMetronome cleanup', () => {
  it('creates one scheduler and clears it exactly once across repeated starts and stops', () => {
    const setIntervalFn = vi.fn(() => 7)
    const clearIntervalFn = vi.fn()
    const context = {
      currentTime: 0, state: 'running', destination: {}, resume: vi.fn(), close: vi.fn(),
      createOscillator: vi.fn(() => ({ type: '', frequency: { setValueAtTime: vi.fn() }, connect: vi.fn(), start: vi.fn(), stop: vi.fn() })),
      createGain: vi.fn(() => ({ gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: vi.fn() })),
    } as unknown as AudioContext
    const metronome = new PracticeMetronome({ contextFactory: () => context, setIntervalFn, clearIntervalFn })
    metronome.start()
    metronome.start()
    expect(setIntervalFn).toHaveBeenCalledTimes(1)
    metronome.stop()
    metronome.stop()
    expect(clearIntervalFn).toHaveBeenCalledTimes(1)
  })
})
