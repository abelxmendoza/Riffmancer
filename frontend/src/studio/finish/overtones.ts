import { makeFft } from '../analysis/fft'

const WINDOW = 2048
const SIZE = 4096
const fft = makeFft(SIZE)

/**
 * Sharpens a rough pitch reading (to the nearest half semitone) to a few cents, from where the voice's
 * overtones really sit. Works on gritty singing, where trackers that follow the wave give up. NaN stays NaN.
 */
export function sharpenPitch(samples: Float32Array, sampleRate: number, rough: Float32Array, step: number): Float32Array {
  const factor = Math.max(1, Math.round(sampleRate / 16000))
  const rate = sampleRate / factor
  const voice = new Float32Array(Math.floor(samples.length / factor))
  for (let i = 0; i < voice.length; i++) { let sum = 0; for (let j = 0; j < factor; j++) sum += samples[i * factor + j]; voice[i] = sum / factor }
  const window = Float64Array.from({ length: WINDOW }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / WINDOW))
  const re = new Float64Array(SIZE), im = new Float64Array(SIZE)
  const bin = rate / SIZE
  const size = (k: number) => Math.log(re[k] ** 2 + im[k] ** 2 + 1e-12)
  return rough.map((midi, frame) => {
    if (Number.isNaN(midi)) return NaN
    const start = Math.round((frame + 0.5) * step * rate) - WINDOW / 2
    re.fill(0); im.fill(0)
    for (let i = 0; i < WINDOW; i++) re[i] = (voice[start + i] ?? 0) * window[i]
    fft(re, im)
    const hz = 440 * 2 ** ((midi - 69) / 12)
    const found: { cents: number; weight: number }[] = []
    for (let h = 1; h <= 12 && h * hz < rate * 0.42; h++) {
      const from = Math.max(2, Math.floor((h * hz * 2 ** (-0.6 / 12)) / bin)), to = Math.ceil((h * hz * 2 ** (0.6 / 12)) / bin)
      let top = from
      for (let k = from; k <= to; k++) if (size(k) > size(top)) top = k
      // The strongest point has to be a peak, not the shoulder of something next door.
      const a = size(top - 1), b = size(top), c = size(top + 1)
      if (a > b || c > b) continue
      const place = top + (a - c) / (2 * (a - 2 * b + c) || 1)
      // A peak has to stand clear of the dip beside it. Higher overtones show the pitch more finely.
      const dip = Math.min(size(Math.max(1, Math.round(top - (hz / bin) * 0.45))), size(Math.round(top + (hz / bin) * 0.45)))
      const clear = b - dip
      if (clear > 1.5) found.push({ cents: 12 * Math.log2((place * bin) / (h * hz)), weight: Math.min(6, clear) * Math.sqrt(h) })
    }
    if (found.length < 2) return midi
    found.sort((a, b) => a.cents - b.cents)
    let half = found.reduce((sum, one) => sum + one.weight, 0) / 2
    for (const one of found) { half -= one.weight; if (half <= 0) return midi + one.cents }
    return midi
  })
}
