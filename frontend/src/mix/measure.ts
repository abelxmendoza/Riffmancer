/**
 * Measuring sound the way ears and streaming sites do. Pure functions on sample arrays, no Web Audio.
 *
 * - Loudness in LUFS (ITU-R BS.1770-4 / EBU R128): K-weighting (a high shelf for the head's
 *   acoustic boost around 2 kHz plus a high-pass for the ear's weak bass), mean square over 400 ms
 *   blocks, then the absolute (-70 LUFS) and relative (-10 LU) gates. Spotify and YouTube play
 *   music at about -14 LUFS, so that is the release target.
 * - Spectrum in 1/3-octave bands (the resolution of the ear's critical bands), from an FFT.
 *   Two parts loud in the same band mask each other: that is the "mud" and "fighting" in a mix.
 */

export interface Biquad { b0: number; b1: number; b2: number; a1: number; a2: number }

/** The two K-weighting filters for any sample rate (the analog-prototype form from libebur128, MIT). At 48 kHz this gives the exact ITU coefficients. */
export function kWeighting(rate: number): [Biquad, Biquad] {
  let k = Math.tan((Math.PI * 1681.974450955533) / rate)
  let q = 0.7071752369554196
  const vh = Math.pow(10, 3.999843853973347 / 20)
  const vb = Math.pow(vh, 0.4996667741545416)
  let a0 = 1 + k / q + k * k
  const shelf = { b0: (vh + (vb * k) / q + k * k) / a0, b1: (2 * (k * k - vh)) / a0, b2: (vh - (vb * k) / q + k * k) / a0, a1: (2 * (k * k - 1)) / a0, a2: (1 - k / q + k * k) / a0 }
  k = Math.tan((Math.PI * 38.13547087602444) / rate)
  q = 0.5003270373238773
  a0 = 1 + k / q + k * k
  const highpass = { b0: 1, b1: -2, b2: 1, a1: (2 * (k * k - 1)) / a0, a2: (1 - k / q + k * k) / a0 }
  return [shelf, highpass]
}

export function filter(input: Float32Array, coefficients: Biquad): Float32Array {
  const { b0, b1, b2, a1, a2 } = coefficients
  const out = new Float32Array(input.length)
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0
  for (let i = 0; i < input.length; i++) {
    const x = input[i]
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
    out[i] = y
    x2 = x1; x1 = x; y2 = y1; y1 = y
  }
  return out
}

export const SILENT = -70

/** Integrated loudness in LUFS of one or more channels (summed with equal weight, as for L and R). */
export function integratedLoudness(channels: Float32Array[], rate: number): number {
  if (!channels.length || !channels[0].length) return SILENT
  const [shelf, highpass] = kWeighting(rate)
  const weighted = channels.map((channel) => filter(filter(channel, shelf), highpass))
  const block = Math.round(0.4 * rate)
  const hop = Math.round(0.1 * rate)
  const length = weighted[0].length
  const blocks: number[] = []
  if (length < block) {
    blocks.push(weighted.reduce((sum, channel) => sum + meanSquare(channel, 0, length), 0))
  } else {
    for (let start = 0; start + block <= length; start += hop) blocks.push(weighted.reduce((sum, channel) => sum + meanSquare(channel, start, start + block), 0))
  }
  const lufs = (power: number) => (power > 0 ? -0.691 + 10 * Math.log10(power) : -Infinity)
  const loud = blocks.filter((power) => lufs(power) > SILENT)
  if (!loud.length) return SILENT
  const relative = lufs(average(loud)) - 10
  const kept = loud.filter((power) => lufs(power) > relative)
  return Math.max(SILENT, lufs(average(kept.length ? kept : loud)))
}

function meanSquare(data: Float32Array, start: number, end: number): number {
  let sum = 0
  for (let i = start; i < end; i++) sum += data[i] * data[i]
  return end > start ? sum / (end - start) : 0
}

const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length

/** Highest absolute sample, in dBFS. */
export function peakDb(channels: Float32Array[]): number {
  let peak = 0
  for (const channel of channels) for (let i = 0; i < channel.length; i++) peak = Math.max(peak, Math.abs(channel[i]))
  return peak > 0 ? 20 * Math.log10(peak) : -Infinity
}

/** In-place radix-2 FFT. `re` and `im` must have the same power-of-two length. */
export function fft(re: Float64Array, im: Float64Array) {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]] }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const angle = (-2 * Math.PI) / size
    const wr = Math.cos(angle), wi = Math.sin(angle)
    for (let start = 0; start < n; start += size) {
      let cr = 1, ci = 0
      for (let k = 0; k < size / 2; k++) {
        const a = start + k, b = a + size / 2
        const tr = re[b] * cr - im[b] * ci
        const ti = re[b] * ci + im[b] * cr
        re[b] = re[a] - tr; im[b] = im[a] - ti
        re[a] += tr; im[a] += ti
        const next = cr * wr - ci * wi
        ci = cr * wi + ci * wr
        cr = next
      }
    }
  }
}

/** Centre frequencies of the 1/3-octave bands from 25 Hz to 16 kHz (the ISO series, rounded). */
export const BANDS: number[] = Array.from({ length: 29 }, (_, index) => 1000 * Math.pow(2, (index - 16) / 3))

/** Average power (mean square) per 1/3-octave band in dB, skipping silent frames. A full-scale sine reads about -3 dB. */
export function bandLevels(channels: Float32Array[], rate: number, size = 4096): number[] {
  const length = channels[0]?.length ?? 0
  const power = new Float64Array(BANDS.length)
  const window = Float64Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (size - 1)))
  const windowPower = window.reduce((sum, value) => sum + value * value, 0)
  const edges = BANDS.map((centre) => [centre / Math.pow(2, 1 / 6), centre * Math.pow(2, 1 / 6)])
  const bandOf = Int16Array.from({ length: size / 2 }, (_, bin) => edges.findIndex(([low, high]) => (bin * rate) / size >= low && (bin * rate) / size < high))
  let frames = 0
  for (let start = 0; start + size <= length; start += size) {
    const re = new Float64Array(size)
    const im = new Float64Array(size)
    let energy = 0
    for (let i = 0; i < size; i++) {
      let sample = 0
      for (const channel of channels) sample += channel[start + i]
      sample /= channels.length
      re[i] = sample * window[i]
      energy += sample * sample
    }
    if (energy / size < 1e-8) continue
    frames++
    fft(re, im)
    for (let bin = 1; bin < size / 2; bin++) {
      const band = bandOf[bin]
      if (band < 0) continue
      // Parseval: one-sided bins, scaled by the window, add up to the frame's mean square.
      power[band] += (2 * (re[bin] * re[bin] + im[bin] * im[bin])) / (windowPower * size)
    }
  }
  return Array.from(power, (value) => (frames && value > 0 ? 10 * Math.log10(value / frames) : -120))
}

/** Index of the band nearest a frequency. */
export function bandAt(freq: number): number {
  let best = 0
  for (let i = 1; i < BANDS.length; i++) if (Math.abs(Math.log(BANDS[i] / freq)) < Math.abs(Math.log(BANDS[best] / freq))) best = i
  return best
}

/** Rounds a band centre to the number a person would say: 63, 80, 125, 2.5k… */
export function hzLabel(freq: number): string {
  if (freq >= 1000) return `${Number((freq / 1000).toPrecision(2))} kHz`
  return `${Math.round(freq / (freq < 100 ? 1 : 5)) * (freq < 100 ? 1 : 5)} Hz`
}
