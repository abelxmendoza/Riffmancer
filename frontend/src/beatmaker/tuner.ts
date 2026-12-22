import type { TuningDefinition } from './fretboard'
import { midiToFrequency, noteName } from './theory'

export const MIN_TUNER_FREQUENCY = 28
export const MAX_TUNER_FREQUENCY = 1300

export interface DetectedPitch {
  frequency: number
  midi: number
  note: string
  cents: number
}

export interface TunerTarget {
  stringIndex: number
  label: string
  midi: number
  note: string
  frequency: number
}

export function pitchForFrequency(frequency: number, targetMidi?: number): DetectedPitch | undefined {
  if (!Number.isFinite(frequency) || frequency < MIN_TUNER_FREQUENCY || frequency > MAX_TUNER_FREQUENCY) {
    return undefined
  }

  const midi = targetMidi ?? Math.round(69 + 12 * Math.log2(frequency / 440))
  if (!Number.isFinite(midi)) return undefined
  const cents = 1200 * Math.log2(frequency / midiToFrequency(midi))

  return {
    frequency,
    midi,
    note: noteName(midi),
    cents: Math.abs(cents) < 1e-10 ? 0 : cents,
  }
}

export function targetsForTuning(tuning: TuningDefinition): TunerTarget[] {
  return tuning.strings.map((midi, stringIndex) => ({
    stringIndex,
    label: tuning.labels[stringIndex] ?? noteName(midi).replace(/-?\d+$/, ''),
    midi,
    note: noteName(midi),
    frequency: midiToFrequency(midi),
  }))
}

export function detectFundamental(samples: Float32Array, sampleRate: number): DetectedPitch | undefined {
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) return undefined

  const minLag = Math.max(2, Math.floor(sampleRate / MAX_TUNER_FREQUENCY))
  const maxLag = Math.min(Math.floor(sampleRate / MIN_TUNER_FREQUENCY), Math.floor(samples.length / 2))
  if (samples.length < Math.ceil(sampleRate / MIN_TUNER_FREQUENCY) * 2 || maxLag <= minLag + 2) {
    return undefined
  }

  let mean = 0
  for (const sample of samples) mean += sample
  mean /= samples.length

  let energy = 0
  for (const sample of samples) {
    const centered = sample - mean
    energy += centered * centered
  }
  const rms = Math.sqrt(energy / samples.length)
  if (rms < 0.01) return undefined

  const difference = new Float64Array(maxLag + 1)
  const normalized = new Float64Array(maxLag + 1)
  normalized[0] = 1

  let runningSum = 0
  for (let lag = 1; lag <= maxLag; lag++) {
    let sum = 0
    const limit = samples.length - lag
    for (let index = 0; index < limit; index++) {
      const delta = (samples[index] - mean) - (samples[index + lag] - mean)
      sum += delta * delta
    }
    difference[lag] = sum
    runningSum += sum
    normalized[lag] = runningSum === 0 ? 1 : sum * lag / runningSum
  }

  const threshold = 0.15
  let bestLag = 0
  for (let lag = minLag; lag < maxLag; lag++) {
    if (normalized[lag] >= threshold) continue
    while (lag + 1 <= maxLag && normalized[lag + 1] < normalized[lag]) lag += 1
    bestLag = lag
    break
  }

  if (bestLag === 0) {
    let bestValue = Number.POSITIVE_INFINITY
    for (let lag = minLag; lag <= maxLag; lag++) {
      if (normalized[lag] < bestValue) {
        bestValue = normalized[lag]
        bestLag = lag
      }
    }
    if (bestValue > 0.3) return undefined
  }

  const left = normalized[bestLag - 1] ?? normalized[bestLag]
  const center = normalized[bestLag]
  const right = normalized[bestLag + 1] ?? normalized[bestLag]
  const denominator = left - 2 * center + right
  const correction = Math.abs(denominator) < 1e-12 ? 0 : 0.5 * (left - right) / denominator
  const refinedLag = bestLag + Math.max(-1, Math.min(1, correction))

  return pitchForFrequency(sampleRate / refinedLag)
}
