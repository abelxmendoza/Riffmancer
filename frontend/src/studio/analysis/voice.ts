import { fft } from './vocalMatch'

/**
 * Listens to one of your takes and measures what a vocal chain should react to: where your voice
 * sits (low, middle, high), how bright your S's are, how much your level jumps around, and how
 * gritty the voice already is. Pure DSP, runs in the browser and in tests. Estimates only.
 */

export interface VoiceTraits {
  /** Typical pitch of the sung parts, Hz (0 when no pitch was found, e.g. screams). */
  pitch: number
  range: 'low' | 'mid' | 'high'
  /** Share of energy in the "s" band (5–10 kHz) against the voice, 0–1. */
  sibilance: number
  /** Loud parts minus quieter sung parts, dB. */
  dynamics: number
  /** Upper-harmonic fizz against the body of the voice, 0–1. Screams and rasp push it up. */
  grit: number
  /** Seconds of voice that were heard. */
  voiced: number
}

const percentile = (values: number[], p: number) => {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.round((p / 100) * (sorted.length - 1))))]
}

/** Pitch of one frame by autocorrelation, 70–700 Hz, or 0 when it isn't clearly pitched. */
function framePitch(frame: Float32Array, sampleRate: number): number {
  const minLag = Math.floor(sampleRate / 700)
  const maxLag = Math.min(frame.length - 1, Math.floor(sampleRate / 70))
  let energy = 0
  for (let i = 0; i < frame.length; i++) energy += frame[i] * frame[i]
  if (energy <= 0) return 0
  let best = 0, bestLag = 0
  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0
    for (let i = 0; i + lag < frame.length; i++) sum += frame[i] * frame[i + lag]
    const score = sum / energy
    if (score > best) { best = score; bestLag = lag }
  }
  return best > 0.5 && bestLag ? sampleRate / bestLag : 0
}

export function analyzeVoice(input: { sampleRate: number; channels: Float32Array[] }): VoiceTraits {
  const { sampleRate } = input
  const length = Math.min(...input.channels.map((channel) => channel.length), Math.floor(sampleRate * 90))
  const mono = new Float32Array(length)
  for (const channel of input.channels) for (let i = 0; i < length; i++) mono[i] += channel[i] / input.channels.length

  const size = 2048
  const hop = 2048
  const levels: number[] = []
  for (let start = 0; start + size <= length; start += hop) {
    let sum = 0
    for (let i = start; i < start + size; i++) sum += mono[i] * mono[i]
    levels.push(10 * Math.log10(Math.max(1e-12, sum / size)))
  }
  const loud = percentile(levels, 95)
  const gate = Math.max(loud - 30, -60)
  const pitches: number[] = []
  const voicedLevels: number[] = []
  let sib = 0, body = 0, upper = 0, low = 0
  const re = new Float64Array(size)
  const im = new Float64Array(size)
  const binHz = sampleRate / size
  levels.forEach((level, index) => {
    if (level < gate) return
    const start = index * hop
    voicedLevels.push(level)
    // Pitch on a downsampled 40 ms window keeps it fast.
    const step = Math.max(1, Math.round(sampleRate / 11025))
    const window = new Float32Array(Math.floor(Math.min(size, 0.04 * sampleRate * step) / step))
    for (let i = 0; i < window.length; i++) window[i] = mono[start + i * step]
    const pitch = framePitch(window, sampleRate / step)
    if (pitch) pitches.push(pitch)
    for (let i = 0; i < size; i++) { re[i] = mono[start + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1))); im[i] = 0 }
    fft(re, im)
    for (let k = 1; k < size / 2; k++) {
      const hz = k * binHz
      const power = re[k] * re[k] + im[k] * im[k]
      if (hz >= 100 && hz < 1000) low += power
      if (hz >= 300 && hz < 1500) body += power
      if (hz >= 2000 && hz < 5000) upper += power
      if (hz >= 5000 && hz < 10000) sib += power
    }
  })
  const pitch = pitches.length >= 3 ? percentile(pitches, 50) : 0
  const voiceTotal = low + upper + sib
  return {
    pitch: Math.round(pitch),
    range: !pitch ? 'mid' : pitch < 155 ? 'low' : pitch < 270 ? 'mid' : 'high',
    sibilance: Math.round((voiceTotal ? sib / voiceTotal : 0) * 100) / 100,
    dynamics: Math.round((percentile(voicedLevels, 95) - percentile(voicedLevels, 30)) * 10) / 10,
    grit: Math.round(Math.min(1, body ? upper / body / 0.6 : 0) * 100) / 100,
    voiced: Math.round(((voicedLevels.length * hop) / sampleRate) * 10) / 10,
  }
}
