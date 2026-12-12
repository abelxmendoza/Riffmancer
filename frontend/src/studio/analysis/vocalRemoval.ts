/**
 * Quick vocal removal in the browser, for when the Demucs server isn't running.
 *
 * Most mixes put the lead vocal dead center, so subtracting the right channel from the left
 * cancels it (the old "karaoke" trick). That also cancels everything else in the center, mainly
 * kick, snare and bass, so the low end of the center is put back. It's rough: reverb on the voice
 * stays, and songs mixed in mono or with wide vocals don't work. Demucs is far better.
 */

export interface StereoInput {
  sampleRate: number
  channels: Float32Array[]
}

export interface QuickRemoval {
  channels: Float32Array[]
  /** False when the song is (nearly) mono, so the trick can't work. */
  works: boolean
  /** How much of the song's energy was in the center, 0–1. */
  center: number
}

/** Two cascaded one-pole low-pass filters (gentle 12 dB/octave). */
function lowpass(input: Float32Array, sampleRate: number, frequency: number): Float32Array {
  const a = Math.exp((-2 * Math.PI * frequency) / sampleRate)
  const out = new Float32Array(input.length)
  let y1 = 0, y2 = 0
  for (let i = 0; i < input.length; i++) {
    y1 = (1 - a) * input[i] + a * y1
    y2 = (1 - a) * y1 + a * y2
    out[i] = y2
  }
  return out
}

export function removeVocalsQuick(input: StereoInput, options: { keepBelow?: number } = {}): QuickRemoval {
  const [left, right = left] = input.channels
  const length = Math.min(left.length, right.length)
  const mid = new Float32Array(length)
  const side = new Float32Array(length)
  let midEnergy = 0, sideEnergy = 0
  for (let i = 0; i < length; i++) {
    mid[i] = (left[i] + right[i]) / 2
    side[i] = (left[i] - right[i]) / 2
    midEnergy += mid[i] * mid[i]
    sideEnergy += side[i] * side[i]
  }
  const bass = lowpass(mid, input.sampleRate, options.keepBelow ?? 160)
  const outLeft = new Float32Array(length)
  const outRight = new Float32Array(length)
  let peak = 0
  for (let i = 0; i < length; i++) {
    outLeft[i] = side[i] + bass[i]
    outRight[i] = -side[i] + bass[i]
    peak = Math.max(peak, Math.abs(outLeft[i]), Math.abs(outRight[i]))
  }
  // Bring it back up toward the original level (the side is usually much quieter than the mix).
  const gain = peak > 0 ? Math.min(4, 0.89 / peak) : 1
  for (let i = 0; i < length; i++) { outLeft[i] *= gain; outRight[i] *= gain }
  const total = midEnergy + sideEnergy
  return { channels: [outLeft, outRight], works: input.channels.length > 1 && total > 0 && sideEnergy / total > 0.02, center: total ? midEnergy / total : 1 }
}

/** Adds stems (drums + bass + other) back into one stereo track. */
export function mixStems(stems: StereoInput[]): StereoInput {
  const sampleRate = stems[0]?.sampleRate ?? 44100
  const length = Math.max(0, ...stems.map((stem) => Math.min(...stem.channels.map((channel) => channel.length))))
  const out = [new Float32Array(length), new Float32Array(length)]
  for (const stem of stems) {
    const [l, r = l] = stem.channels
    for (let i = 0; i < Math.min(l.length, r.length, length); i++) { out[0][i] += l[i]; out[1][i] += r[i] }
  }
  let peak = 0
  for (const channel of out) for (let i = 0; i < length; i++) peak = Math.max(peak, Math.abs(channel[i]))
  if (peak > 0.99) for (const channel of out) for (let i = 0; i < length; i++) channel[i] *= 0.99 / peak
  return { sampleRate, channels: out }
}
