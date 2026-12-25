import { fft } from '../studio/analysis/fft'

/**
 * What one track sounds like, boiled down to a few numbers ten times a second: how loud it is to an ear
 * (K-weighting, ITU-R BS.1770) and how much of it sits in each part of the range. Pure, and small enough
 * to keep for every track of a song at once.
 */

/** Edges of the ranges, in Hz. */
export const EDGES = [20, 60, 120, 250, 500, 1000, 2000, 4000, 6000, 9000, 16000] as const
export const BANDS = EDGES.length - 1
/** Seconds per step. */
export const TICK = 0.1

export interface TrackPrint {
  ticks: number
  seconds: number
  /** Power per tick and range, both sides added. */
  power: Float32Array
  /** The same, weighted the way ears hear it. Adds up to loudness. */
  heard: Float32Array
  /** Highest sample, 1 is full scale. */
  peak: number
  /** Seconds of the track flattened against its own ceiling. */
  clipped: number
  /** How alike left and right are below 120 Hz, from -1 to 1. */
  lowMono: number
}

/** The K-weighting curve's power gain at a frequency: a shelf that lifts the top, and a low cut. */
export function kGain(hz: number): number {
  const mag = (b: number[], a: number[], rate: number) => {
    const w = (2 * Math.PI * hz) / rate, c1 = Math.cos(w), s1 = Math.sin(w), c2 = Math.cos(2 * w), s2 = Math.sin(2 * w)
    const size = ([x, y, z]: number[]) => (x + y * c1 + z * c2) ** 2 + (y * s1 + z * s2) ** 2
    return size(b) / size(a)
  }
  // The standard's own coefficients, given for 48 kHz.
  return mag([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, 0.73248077421585], 48000)
    * mag([1, -2, 1], [1, -1.99004745483398, 0.99007225036621], 48000)
}

export const db = (power: number) => 10 * Math.log10(Math.max(1e-14, power))

export function listen(left: Float32Array, right: Float32Array, sampleRate: number): TrackPrint {
  const size = 4096, hop = Math.round(sampleRate * TICK), ticks = Math.max(1, Math.floor(left.length / hop))
  const power = new Float32Array(ticks * BANDS), heard = new Float32Array(ticks * BANDS)
  const window = Float64Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size))
  const re = new Float64Array(size), im = new Float64Array(size)
  const from = Math.ceil((EDGES[0] * size) / sampleRate), to = Math.min(size / 2 - 1, Math.floor((EDGES[BANDS] * size) / sampleRate))
  const band = new Uint8Array(size / 2), weight = new Float64Array(size / 2)
  for (let k = from; k <= to; k++) { const hz = (k * sampleRate) / size; while (band[k] < BANDS - 1 && hz >= EDGES[band[k] + 1]) band[k]++; weight[k] = kGain(Math.min(hz, 20000)) }
  // A Hann window keeps 3/8 of the power; each bin stands for its mirror too.
  const scale = 2 / (size * size * 0.375)
  let cross = 0, lowLeft = 0, lowRight = 0
  for (let tick = 0; tick < ticks; tick++) {
    const start = Math.round((tick + 0.5) * hop - size / 2)
    for (let i = 0; i < size; i++) { const at = start + i, inside = at >= 0 && at < left.length; re[i] = inside ? left[at] * window[i] : 0; im[i] = inside ? right[at] * window[i] : 0 }
    // Left and right go through one transform together and are told apart afterwards.
    fft(re, im)
    for (let k = from; k <= to; k++) {
      const m = size - k
      const lr = (re[k] + re[m]) / 2, li = (im[k] - im[m]) / 2, rr = (im[k] + im[m]) / 2, ri = (re[m] - re[k]) / 2
      const l = lr * lr + li * li, r = rr * rr + ri * ri, both = (l + r) * scale, slot = tick * BANDS + band[k]
      power[slot] += both; heard[slot] += both * weight[k]
      if (band[k] < 2) { cross += lr * rr + li * ri; lowLeft += l; lowRight += r }
    }
  }
  let peak = 0
  for (const side of left === right ? [left] : [left, right]) for (let i = 0; i < side.length; i++) { const value = Math.abs(side[i]); if (value > peak) peak = value }
  // Three or more samples in a row stuck at the very top, reached at speed, is a flattened wave. A deep
  // kick lingers near its top too, but it slows down on the way there.
  let flat = 0
  if (peak > 0.5) for (const side of left === right ? [left] : [left, right]) {
    let run = 0
    for (let i = 0; i <= side.length; i++) {
      if (i < side.length && Math.abs(side[i]) >= peak * 0.9995) run++
      else { const start = i - run; if (run >= 3 && start >= 2 && Math.abs(side[start] - side[start - 2]) > peak * 0.002) flat += run; run = 0 }
    }
  }
  return { ticks, seconds: left.length / sampleRate, power, heard, peak, clipped: flat / sampleRate, lowMono: lowLeft && lowRight ? cross / Math.sqrt(lowLeft * lowRight) : 1 }
}

/** Loudness of each tick over the 0.4 s around it, as the standard measures it, in LUFS. */
export function moments(print: TrackPrint): Float32Array {
  const each = new Float64Array(print.ticks)
  for (let tick = 0; tick < print.ticks; tick++) for (let b = 0; b < BANDS; b++) each[tick] += print.heard[tick * BANDS + b]
  return Float32Array.from(each, (_, tick) => {
    let sum = 0, count = 0
    for (let i = Math.max(0, tick - 1); i <= Math.min(print.ticks - 1, tick + 2); i++) { sum += each[i]; count++ }
    return -0.691 + db(sum / count)
  })
}

const mean = (levels: number[]) => db(levels.reduce((sum, level) => sum + 10 ** (level / 10), 0) / Math.max(1, levels.length))

/** Loudness of the whole track without its quiet stretches, in LUFS. Undefined when it's silent. */
export function loudness(print: TrackPrint): number | undefined {
  const loud = [...moments(print)].filter((level) => level > -70)
  if (!loud.length) return undefined
  const gate = mean(loud) - 10
  return mean(loud.filter((level) => level > gate))
}

export function addPrints(prints: readonly TrackPrint[]): TrackPrint {
  const ticks = Math.max(1, ...prints.map((print) => print.ticks))
  const out: TrackPrint = { ticks, seconds: Math.max(0, ...prints.map((print) => print.seconds)), power: new Float32Array(ticks * BANDS), heard: new Float32Array(ticks * BANDS), peak: 0, clipped: 0, lowMono: 1 }
  for (const print of prints) for (let i = 0; i < print.power.length; i++) { out.power[i] += print.power[i]; out.heard[i] += print.heard[i] }
  return out
}

/** The highest point of the wave between samples too, near the loudest ones, as a real speaker would reach. */
export function truePeak(samples: Float32Array, peak: number): number {
  let top = peak
  const near = peak * 0.8
  for (let i = 8; i < samples.length - 8; i++) {
    if (Math.abs(samples[i]) < near) continue
    for (const part of [0.25, 0.5, 0.75]) {
      let sum = 0
      for (let n = -7; n <= 8; n++) { const x = part - n, wide = Math.cos((Math.PI * x) / 17) ** 2; sum += samples[i + n] * (Math.sin(Math.PI * x) / (Math.PI * x)) * wide }
      if (Math.abs(sum) > top) top = Math.abs(sum)
    }
  }
  return top
}
