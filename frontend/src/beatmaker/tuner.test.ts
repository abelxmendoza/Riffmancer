import { describe, expect, it } from 'vitest'
import { getTuning } from './fretboard'
import { detectFundamental, pitchForFrequency, targetsForTuning } from './tuner'

const SAMPLE_RATE = 48_000

function synthesize(frequency: number, options: { length?: number; harmonic?: number } = {}): Float32Array {
  const length = options.length ?? 8192
  const harmonic = options.harmonic ?? 0
  return Float32Array.from({ length }, (_, index) => {
    const phase = 2 * Math.PI * frequency * index / SAMPLE_RATE
    return 0.35 * Math.sin(phase) + harmonic * Math.sin(phase * 2)
  })
}

describe('tuner note math', () => {
  it('maps concert A to A4 with no tuning error', () => {
    expect(pitchForFrequency(440)).toEqual({
      frequency: 440,
      midi: 69,
      note: 'A4',
      cents: 0,
    })
  })

  it('reports the signed cents offset from the nearest chromatic note', () => {
    const pitch = pitchForFrequency(445)

    expect(pitch?.note).toBe('A4')
    expect(pitch?.midi).toBe(69)
    expect(pitch?.cents).toBeCloseTo(19.56, 1)
  })

  it('recognizes the low E string on a guitar', () => {
    const pitch = pitchForFrequency(82.4069)

    expect(pitch?.note).toBe('E2')
    expect(pitch?.midi).toBe(40)
    expect(pitch?.cents).toBeCloseTo(0, 1)
  })

  it('measures cents against a fixed target string', () => {
    const pitch = pitchForFrequency(440, 68)

    expect(pitch?.note).toBe('G#4')
    expect(pitch?.midi).toBe(68)
    expect(pitch?.cents).toBeCloseTo(100, 5)
  })

  it('rejects unusable frequencies outside the instrument range', () => {
    expect(pitchForFrequency(0)).toBeUndefined()
    expect(pitchForFrequency(27.99)).toBeUndefined()
    expect(pitchForFrequency(1300.01)).toBeUndefined()
    expect(pitchForFrequency(Number.NaN)).toBeUndefined()
    expect(pitchForFrequency(Number.POSITIVE_INFINITY)).toBeUndefined()
  })

  it('builds open-string targets in the tuning display order', () => {
    const targets = targetsForTuning(getTuning('guitar-drop-d'))

    expect(targets).toHaveLength(6)
    expect(targets[0]).toMatchObject({ stringIndex: 0, label: 'e', midi: 64, note: 'E4' })
    expect(targets[0].frequency).toBeCloseTo(329.6276, 3)
    expect(targets[5]).toMatchObject({ stringIndex: 5, label: 'D', midi: 38, note: 'D2' })
    expect(targets[5].frequency).toBeCloseTo(73.4162, 3)
  })
})

describe('fundamental detection', () => {
  it('rejects silence and buffers too short for a stable instrument pitch', () => {
    expect(detectFundamental(new Float32Array(8192), SAMPLE_RATE)).toBeUndefined()
    expect(detectFundamental(synthesize(110, { length: 100 }), SAMPLE_RATE)).toBeUndefined()
  })

  it('detects a five-string bass low B without doubling the octave', () => {
    const pitch = detectFundamental(synthesize(30.8677), SAMPLE_RATE)

    expect(pitch?.frequency).toBeCloseTo(30.8677, 0)
    expect(pitch?.note).toBe('B0')
  })

  it('detects a guitar low E', () => {
    const pitch = detectFundamental(synthesize(82.4069), SAMPLE_RATE)

    expect(pitch?.frequency).toBeCloseTo(82.4069, 0)
    expect(pitch?.note).toBe('E2')
  })

  it('keeps the fundamental when the second harmonic is stronger', () => {
    const pitch = detectFundamental(synthesize(110, { harmonic: 0.7 }), SAMPLE_RATE)

    expect(pitch?.frequency).toBeCloseTo(110, 0)
    expect(pitch?.note).toBe('A2')
  })

  it('detects a high guitar E within the supported range', () => {
    const pitch = detectFundamental(synthesize(329.6276), SAMPLE_RATE)

    expect(pitch?.frequency).toBeCloseTo(329.6276, 0)
    expect(pitch?.note).toBe('E4')
  })
})
