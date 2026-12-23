/**
 * Follows the main melody in a finished vocal: layered, distorted and drenched in effects, where a
 * single-voice pitch tracker hears mostly noise. For every 20 ms it scores each possible note by how
 * much of its harmonic series is there, then picks the smoothest path through those scores.
 * Octaves are the least certain part, so anything scoring against this should ignore them.
 */

export interface MelodyFrame { seconds: number; /** MIDI pitch, or undefined where nobody is singing. */ midi?: number }

const LOW = 41
const HIGH = 74
const STEP = 0.5
const HARMONICS = 10
const DECAY = 0.9
const JUMP = 0.3
const WINDOW = 2048
const SIZE = WINDOW * 2

/** In-place complex FFT with tables made once. */
function makeFft(size: number) {
  const cos = new Float64Array(size / 2)
  const sin = new Float64Array(size / 2)
  for (let i = 0; i < size / 2; i++) { cos[i] = Math.cos((2 * Math.PI * i) / size); sin[i] = -Math.sin((2 * Math.PI * i) / size) }
  const swap = new Uint32Array(size)
  for (let i = 1, j = 0; i < size; i++) { let bit = size >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; swap[i] = j }
  return (re: Float64Array, im: Float64Array) => {
    for (let i = 1; i < size; i++) { const j = swap[i]; if (i < j) { const a = re[i]; re[i] = re[j]; re[j] = a; const b = im[i]; im[i] = im[j]; im[j] = b } }
    for (let span = 1; span < size; span <<= 1) {
      const stride = size / (span * 2)
      for (let start = 0; start < size; start += span * 2) {
        for (let k = 0; k < span; k++) {
          const c = cos[k * stride], s = sin[k * stride]
          const a = start + k, b = a + span
          const tr = re[b] * c - im[b] * s
          const ti = re[b] * s + im[b] * c
          re[b] = re[a] - tr; im[b] = im[a] - ti
          re[a] += tr; im[a] += ti
        }
      }
    }
  }
}

export function trackMelody(samples: Float32Array, sampleRate: number): MelodyFrame[] {
  const factor = Math.max(1, Math.round(sampleRate / 16000))
  const rate = sampleRate / factor
  const voice = new Float32Array(Math.floor(samples.length / factor))
  for (let i = 0; i < voice.length; i++) { let sum = 0; for (let j = 0; j < factor; j++) sum += samples[i * factor + j]; voice[i] = sum / factor }
  const hop = Math.round(rate * 0.02)
  const count = Math.floor((voice.length - WINDOW) / hop)
  if (count < 2) return []

  const notes = Math.round((HIGH - LOW) / STEP) + 1
  const perBin = rate / SIZE
  const bins = SIZE / 2 - 1
  const spots: number[][] = Array.from({ length: notes }, (_, note) => {
    const hz = 440 * 2 ** ((LOW + note * STEP - 69) / 12)
    return Array.from({ length: HARMONICS }, (_, h) => Math.round((hz * (h + 1)) / perBin)).filter((bin) => bin > 0 && bin < bins - 1)
  })
  const window = Float64Array.from({ length: WINDOW }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (WINDOW - 1)))
  const fft = makeFft(SIZE)
  const re = new Float64Array(SIZE)
  const im = new Float64Array(SIZE)
  const level = new Float64Array(count)
  const score = new Float32Array(count * notes)
  const reach = Math.max(1, Math.round(400 / perBin))
  const magnitude = new Float64Array(bins)
  const sums = new Float64Array(bins + 1)

  const rank = (frame: number) => {
    // Divide out the overall colour of the sound so harmonics stand above their neighbourhood.
    for (let i = 0; i < bins; i++) sums[i + 1] = sums[i] + magnitude[i]
    let best = 0
    const row = frame * notes
    const peak = (bin: number) => {
      const from = Math.max(0, bin - reach), to = Math.min(bins, bin + reach + 1)
      const around = (sums[to] - sums[from]) / (to - from) + 1e-6
      return Math.max(0, Math.max(magnitude[bin - 1], magnitude[bin], magnitude[bin + 1]) / around - 1)
    }
    for (let note = 0; note < notes; note++) {
      let total = 0
      let weight = 1
      for (const bin of spots[note]) { total += peak(bin) * weight; weight *= DECAY }
      score[row + note] = total
      if (total > best) best = total
    }
    if (best > 0) for (let note = 0; note < notes; note++) score[row + note] /= best
  }

  // Two real frames ride in one complex transform.
  for (let frame = 0; frame < count; frame += 2) {
    const pair = frame + 1 < count
    re.fill(0); im.fill(0)
    let a = 0, b = 0
    for (let i = 0; i < WINDOW; i++) {
      const one = voice[frame * hop + i]
      re[i] = one * window[i]; a += one * one
      if (pair) { const two = voice[(frame + 1) * hop + i]; im[i] = two * window[i]; b += two * two }
    }
    level[frame] = 10 * Math.log10(a / WINDOW + 1e-12)
    if (pair) level[frame + 1] = 10 * Math.log10(b / WINDOW + 1e-12)
    fft(re, im)
    for (let i = 0; i < bins; i++) { const j = (SIZE - i) % SIZE; magnitude[i] = Math.sqrt(Math.hypot(re[i] + re[j], im[i] - im[j]) / 2) }
    rank(frame)
    if (pair) {
      for (let i = 0; i < bins; i++) { const j = (SIZE - i) % SIZE; magnitude[i] = Math.sqrt(Math.hypot(im[i] + im[j], re[j] - re[i]) / 2) }
      rank(frame + 1)
    }
  }

  // The best path: staying put is free, moving costs more the further it goes, up to a limit.
  const back = new Uint8Array(count * notes)
  let cost = Float64Array.from(score.subarray(0, notes))
  for (let frame = 1; frame < count; frame++) {
    const next = new Float64Array(notes)
    let top = 0
    for (let note = 1; note < notes; note++) if (cost[note] > cost[top]) top = note
    for (let note = 0; note < notes; note++) {
      let best = cost[top] - JUMP * 8
      let from = top
      for (let other = Math.max(0, note - 16); other <= Math.min(notes - 1, note + 16); other++) {
        const value = cost[other] - Math.min(8, Math.abs(note - other) * STEP) * JUMP
        if (value > best) { best = value; from = other }
      }
      next[note] = best + score[frame * notes + note]
      back[frame * notes + note] = from
    }
    cost = next
  }
  let note = 0
  for (let i = 1; i < notes; i++) if (cost[i] > cost[note]) note = i
  const loud = [...level].sort((a, b) => a - b)[Math.floor(count * 0.95)]
  const frames: MelodyFrame[] = new Array(count)
  for (let frame = count - 1; frame >= 0; frame--) {
    frames[frame] = { seconds: (frame * hop + WINDOW / 2) / rate, midi: level[frame] > loud - 19 && level[frame] > -60 ? LOW + note * STEP : undefined }
    if (frame) note = back[frame * notes + note]
  }
  return frames
}
