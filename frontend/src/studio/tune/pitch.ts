/**
 * Pitch tracking for pitch correction, with YIN (de Cheveigné & Kawahara, 2002): for each frame,
 * find the lag where the signal best matches a shifted copy of itself (the period of the vocal
 * folds), using the cumulative-mean-normalised difference so octave errors are rare.
 * Runs on a ~16 kHz copy of the voice, which is plenty for 70–1100 Hz and keeps it fast.
 */

export interface PitchFrame {
  /** Centre of the frame in samples of the original audio. */
  at: number
  /** Fundamental frequency in Hz, or 0 when the frame is unvoiced (breath, consonant, silence). */
  hz: number
}

export interface PitchTrack {
  frames: PitchFrame[]
  /** Samples of the original audio between frames. */
  hop: number
}

const MIN_HZ = 70
const MAX_HZ = 1100
const THRESHOLD = 0.15

/** Averages blocks of `factor` samples: a cheap low-pass and decimation. */
function decimate(input: Float32Array, factor: number): Float32Array {
  const out = new Float32Array(Math.floor(input.length / factor))
  for (let i = 0; i < out.length; i++) {
    let sum = 0
    for (let j = 0; j < factor; j++) sum += input[i * factor + j]
    out[i] = sum / factor
  }
  return out
}

/** YIN on one frame; returns Hz or 0. */
export function yin(frame: Float32Array, rate: number, start = 0, size = frame.length, range: { minHz: number; maxHz: number } = { minHz: MIN_HZ, maxHz: MAX_HZ }): number {
  const maxLag = Math.min(Math.floor(rate / range.minHz), Math.floor(size / 2))
  const minLag = Math.max(2, Math.floor(rate / range.maxHz))
  const window = size - maxLag
  const diff = new Float32Array(maxLag + 1)
  for (let lag = 1; lag <= maxLag; lag++) {
    let sum = 0
    for (let i = 0; i < window; i++) {
      const d = frame[start + i] - frame[start + i + lag]
      sum += d * d
    }
    diff[lag] = sum
  }
  // Cumulative mean normalised difference.
  let running = 0
  const cmnd = new Float32Array(maxLag + 1)
  cmnd[0] = 1
  for (let lag = 1; lag <= maxLag; lag++) {
    running += diff[lag]
    cmnd[lag] = running > 0 ? (diff[lag] * lag) / running : 1
  }
  let lag = -1
  for (let tau = minLag; tau <= maxLag; tau++) {
    if (cmnd[tau] < THRESHOLD) {
      while (tau + 1 <= maxLag && cmnd[tau + 1] < cmnd[tau]) tau++
      lag = tau
      break
    }
  }
  if (lag < 0) return 0
  // Parabolic interpolation for a fractional lag.
  const a = cmnd[lag - 1] ?? cmnd[lag], b = cmnd[lag], c = cmnd[lag + 1] ?? cmnd[lag]
  const shift = (a - c) / (2 * (a - 2 * b + c) || 1)
  const exact = lag + (Number.isFinite(shift) && Math.abs(shift) < 1 ? shift : 0)
  return rate / exact
}

/** Pitch every ~10 ms. Quiet frames count as unvoiced. */
export function trackPitch(samples: Float32Array, rate: number): PitchTrack {
  const factor = Math.max(1, Math.round(rate / 16000))
  const low = decimate(samples, factor)
  const lowRate = rate / factor
  const size = Math.round(0.032 * lowRate)
  const hop = Math.round(0.01 * lowRate)
  // Gate at 40 dB under the loudest frame.
  const energies: number[] = []
  for (let start = 0; start + size <= low.length; start += hop) {
    let sum = 0
    for (let i = 0; i < size; i++) sum += low[start + i] * low[start + i]
    energies.push(sum / size)
  }
  const gate = Math.max(...energies, 0) * 1e-4
  const frames: PitchFrame[] = []
  energies.forEach((energy, index) => {
    const start = index * hop
    const hz = energy > gate && energy > 1e-7 ? yin(low, lowRate, start, size) : 0
    frames.push({ at: (start + size / 2) * factor, hz })
  })
  return { frames: smooth(frames), hop: hop * factor }
}

/** A median of 5 removes single-frame octave jumps; lone voiced or unvoiced frames are filled in. */
function smooth(frames: PitchFrame[]): PitchFrame[] {
  return frames.map((frame, index) => {
    const around = frames.slice(Math.max(0, index - 2), index + 3).map((other) => other.hz)
    const voiced = around.filter((hz) => hz > 0)
    if (voiced.length < 3) return { ...frame, hz: 0 }
    voiced.sort((a, b) => a - b)
    const median = voiced[Math.floor(voiced.length / 2)]
    const hz = frame.hz > 0 && Math.abs(12 * Math.log2(frame.hz / median)) < 1 ? frame.hz : median
    return { ...frame, hz }
  })
}

export const hzToMidi = (hz: number) => 69 + 12 * Math.log2(hz / 440)
