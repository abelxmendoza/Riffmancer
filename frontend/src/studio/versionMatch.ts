/**
 * Is this file from the same version of the song as the one you sang over?
 * Suno makes two versions of every song, and their stems don't line up with each other, so a vocal
 * dropped onto the other version's stems lands off the beat. This compares where the hits fall
 * (an onset envelope) in a few windows across the song, so it works on any stem: drums, bass, the full mix.
 * Pure: takes mono samples, returns a verdict.
 */

export interface VersionCheck {
  same: boolean
  /** How much the no-shift match stands out, averaged over the windows. Same version: about 2 or more. */
  score: number
  /** The same, per window across the song. */
  windows: number[]
  /** Seconds, rounded to 0.01. */
  lengths: [number, number]
}

const HOP_SECONDS = 0.01

/** Rises in loudness every 10 ms, normalised. */
export function onsetEnvelope(samples: Float32Array, rate: number): Float32Array {
  const hop = Math.max(1, Math.round(rate * HOP_SECONDS))
  const frames = Math.floor(samples.length / hop)
  const energy = new Float32Array(frames)
  for (let frame = 0; frame < frames; frame++) {
    let sum = 0
    for (let i = frame * hop; i < (frame + 1) * hop; i++) sum += samples[i] * samples[i]
    energy[frame] = Math.sqrt(sum / hop)
  }
  const rises = new Float32Array(Math.max(0, frames - 1))
  for (let i = 1; i < frames; i++) rises[i - 1] = Math.max(0, energy[i] - energy[i - 1])
  let mean = 0
  for (const value of rises) mean += value
  mean /= rises.length || 1
  let variance = 0
  for (const value of rises) variance += (value - mean) ** 2
  const spread = Math.sqrt(variance / (rises.length || 1)) || 1
  for (let i = 0; i < rises.length; i++) rises[i] = (rises[i] - mean) / spread
  return rises
}

/** How much the match with no shift stands out from the matches with shifts up to ±maxLag frames. */
function standsOut(a: Float32Array, b: Float32Array, start: number, window: number, maxLag: number): number {
  const scores: number[] = []
  for (let lag = -maxLag; lag <= maxLag; lag++) {
    let sum = 0
    for (let i = 0; i < window; i++) sum += a[start + i] * b[start + lag + i]
    scores.push(sum / window)
  }
  const mean = scores.reduce((total, score) => total + score, 0) / scores.length
  const spread = Math.sqrt(scores.reduce((total, score) => total + (score - mean) ** 2, 0) / scores.length) || 1
  return (scores[maxLag] - mean) / spread
}

/**
 * Compares two files from the start: does the no-shift match stand out in windows across the song?
 * Compare like with like: a drum stem with the full song or with drums. Bass or guitar against drums don't
 * line up even from one version. Thresholds come from two real Suno versions of one song: the same version's
 * drums against the full mix stood out by 2 to 3.5, the other version's drums by under 0.6.
 */
export function compareVersions(a: Float32Array, rateA: number, b: Float32Array, rateB: number): VersionCheck {
  const envA = onsetEnvelope(a, rateA)
  const envB = onsetEnvelope(b, rateB)
  const lengths: [number, number] = [Math.round((a.length / rateA) * 100) / 100, Math.round((b.length / rateB) * 100) / 100]
  const usable = Math.min(envA.length, envB.length)
  const maxLag = 150
  const window = Math.min(3000, Math.floor(usable / 5))
  if (window < 300 || usable < window + 2 * maxLag) return { same: false, score: 0, windows: [], lengths }
  const windows = [0.15, 0.35, 0.55, 0.75, 0.9].map((at) => Math.min(usable - window - maxLag, Math.max(maxLag, Math.floor(usable * at - window / 2))))
    .map((start) => Math.round(standsOut(envA, envB, start, window, maxLag) * 10) / 10)
  const score = Math.round((windows.reduce((total, value) => total + value, 0) / windows.length) * 10) / 10
  const same = score >= 1.5 && windows.filter((value) => value >= 1.2).length >= 3
  return { same, score, windows, lengths }
}

/** Mono samples of an AudioBuffer. */
export function monoOf(buffer: AudioBuffer): Float32Array {
  const out = new Float32Array(buffer.length)
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const data = buffer.getChannelData(channel)
    for (let i = 0; i < data.length; i++) out[i] += data[i] / buffer.numberOfChannels
  }
  return out
}

/** What to tell the singer. */
export function describeCheck(check: VersionCheck): string {
  if (check.same) return 'Same version. Your vocal will line up with these stems.'
  return 'This looks like the other version of the song. Its hits don’t line up with the one you sang over, so your vocal would land off the beat. In Suno, use the stems from the version you sang over.'
}
