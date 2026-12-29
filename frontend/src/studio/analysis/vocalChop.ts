/**
 * Vocal chop / stutter extraction: hears a syllable cut up and repeated ("ma-ma-ma-mala")
 * in a reference vocal and turns it into a pattern — how many hits, how far apart, on what
 * grid — that can be re-played on the person's own vocal.
 *
 * Only the pattern is extracted: timing and repeat count. No source audio, words or melody
 * are copied or stored, and the reading is an estimate with a confidence, like every other
 * measurement in analysis/. Pure samples in, pattern out; no Tone, no network.
 */

export type ChopConfidence = 'low' | 'medium' | 'high'

export interface ChopRun {
  /** Where the run starts in the reference, in seconds (source timing, kept for honesty). */
  startSeconds: number
  /** Total hits, including the first syllable: "ma-ma-ma-mala" is 4. */
  hits: number
  spacingSeconds: number
}

export interface ChopPattern {
  hits: number
  /** Extra repeats after the first hit. */
  repeats: number
  spacingSeconds: number
  sliceSeconds: number
  /** Grid name when the spacing lands on one at the given tempo, e.g. "16th". */
  grid?: string
  bpm?: number
  confidence: ChopConfidence
  runs: ChopRun[]
  /** Plain-word reading, e.g. "syllable repeated 4× every 125 ms (16th at 120 BPM)". */
  reading: string
}

const FRAME = 0.005 // 5 ms envelope frames: chops can sit 60 ms apart
const MIN_SPACING = 0.06
const MAX_SPACING = 0.45

const db = (value: number) => 10 * Math.log10(Math.max(value, 1e-12))
const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)] ?? Number.NaN
}

/** RMS energy per 5 ms frame, in dB. */
function fineEnvelope(signal: Float32Array, sampleRate: number): number[] {
  const size = Math.max(1, Math.round(sampleRate * FRAME))
  const frames: number[] = []
  for (let start = 0; start + size <= signal.length; start += size) {
    let sum = 0
    for (let i = start; i < start + size; i++) sum += signal[i] * signal[i]
    frames.push(db(sum / size))
  }
  return frames
}

interface Onset { frame: number; peak: number }

/** Hard attacks: a fast rise out of a dip, loud enough to be the voice. */
function findOnsets(env: number[]): Onset[] {
  const loud = [...env].sort((a, b) => a - b)[Math.floor(env.length * 0.95)] ?? -120
  const onsets: Onset[] = []
  for (let i = 6; i < env.length - 2; i++) {
    if (env[i] < loud - 28) continue
    const dip = Math.min(...env.slice(i - 6, i))
    if (env[i] - dip < 8) continue
    if (env[i + 1] > env[i] + 2) continue // still climbing; the attack is a frame later
    // Time the attack from where it leaves the dip, not where it peaks: peak frames
    // wander by a frame or two and would smear the spacing reading.
    let attack = i
    while (attack > i - 6 && env[attack - 1] > dip + 4) attack--
    const last = onsets[onsets.length - 1]
    if (last && attack - last.frame < MIN_SPACING / FRAME) {
      if (env[i] > last.peak) onsets[onsets.length - 1] = { frame: last.frame, peak: env[i] }
      continue
    }
    onsets.push({ frame: attack, peak: env[i] })
  }
  return onsets
}

/** How alike two slices of waveform are, 0–1. A repeated chop is the same audio again. */
function similarity(signal: Float32Array, aStart: number, bStart: number, length: number, sampleRate: number): number {
  // Onset frames land a few ms either side of the true attack, so search a small lag
  // window for the alignment where the two slices line up.
  const maxLag = Math.round(0.02 * sampleRate)
  const lagStep = Math.max(1, Math.round(0.0005 * sampleRate))
  const step = Math.max(1, Math.floor(length / 2000))
  let best = 0
  for (let lag = -maxLag; lag <= maxLag; lag += lagStep) {
    let ab = 0, aa = 0, bb = 0
    for (let i = 0; i + step <= length; i += step) {
      const a = signal[aStart + i], b = signal[bStart + lag + i]
      if (a === undefined || b === undefined) continue
      ab += a * b; aa += a * a; bb += b * b
    }
    if (aa && bb) best = Math.max(best, Math.abs(ab / Math.sqrt(aa * bb)))
  }
  return best
}

const GRIDS: [string, number][] = [
  ['32nd', 0.125], ['16th triplet', 1 / 6], ['16th', 0.25], ['8th triplet', 1 / 3],
  ['8th', 0.5], ['dotted 8th', 0.75], ['quarter', 1],
]

function gridFor(spacing: number, bpm: number | undefined): string | undefined {
  if (!bpm) return undefined
  const beat = 60 / bpm
  let best: { name: string; error: number } | undefined
  for (const [name, beats] of GRIDS) {
    const error = Math.abs(beats * beat - spacing) / spacing
    if (!best || error < best.error) best = { name, error }
  }
  return best && best.error < 0.1 ? best.name : undefined
}

/**
 * Finds the clearest chop/stutter run in a vocal: the same slice attacked again and again
 * at a steady spacing and a steady level, gated between hits. Delay echoes are rejected by
 * their falling level (each repeat quieter) and un-gated tails; ordinary syllables by their
 * low slice similarity. Returns undefined when nothing convincing is there.
 */
export function detectChopPattern(signal: Float32Array, sampleRate: number, bpm?: number): ChopPattern | undefined {
  if (signal.length < sampleRate * 0.5) return undefined
  const env = fineEnvelope(signal, sampleRate)
  const onsets = findOnsets(env)
  if (onsets.length < 3) return undefined

  interface Candidate extends ChopRun { score: number; similarity: number }
  const candidates: Candidate[] = []

  for (let start = 0; start < onsets.length - 2; start++) {
    const spacings: number[] = []
    const sims: number[] = []
    let hits = 1
    for (let next = start + 1; next < onsets.length; next++) {
      const spacing = (onsets[next].frame - onsets[next - 1].frame) * FRAME
      if (spacing < MIN_SPACING || spacing > MAX_SPACING) break
      if (spacings.length && Math.abs(spacing - median(spacings)) / median(spacings) > 0.25) break
      // Steady level: a chop repeats at full strength, a delay echo fades every time.
      const peaks = onsets.slice(start, next + 1).map((onset) => onset.peak)
      if (Math.max(...peaks) - Math.min(...peaks) > 6) break
      // Gated between hits, or near-identical audio: either marks an edit, not a room.
      const from = onsets[next - 1].frame, to = onsets[next].frame
      const dip = Math.min(...env.slice(from + 2, to))
      const sliceLength = Math.round(spacing * 0.85 * sampleRate)
      const sim = similarity(signal, Math.round(from * FRAME * sampleRate), Math.round(to * FRAME * sampleRate), sliceLength, sampleRate)
      if (sim < 0.55) break
      if (Math.min(onsets[next - 1].peak, onsets[next].peak) - dip < 8 && sim < 0.85) break
      spacings.push(spacing)
      sims.push(sim)
      hits++
    }
    if (hits >= 3) {
      const spacingSeconds = median(spacings)
      const meanSim = sims.reduce((sum, value) => sum + value, 0) / sims.length
      candidates.push({
        startSeconds: onsets[start].frame * FRAME,
        hits,
        spacingSeconds,
        similarity: meanSim,
        score: hits * meanSim,
      })
    }
  }
  if (!candidates.length) return undefined

  candidates.sort((a, b) => b.score - a.score)
  const best = candidates[0]
  // Other runs at about the same spacing back the reading up.
  const agreeing = candidates.filter((run) => Math.abs(run.spacingSeconds - best.spacingSeconds) / best.spacingSeconds < 0.2)
  const runs: ChopRun[] = []
  for (const run of agreeing.sort((a, b) => a.startSeconds - b.startSeconds)) {
    if (runs.some((kept) => Math.abs(kept.startSeconds - run.startSeconds) < run.hits * run.spacingSeconds)) continue
    runs.push({ startSeconds: run.startSeconds, hits: run.hits, spacingSeconds: run.spacingSeconds })
  }
  const hits = Math.round(median(runs.map((run) => run.hits)))
  const spacingSeconds = median(runs.map((run) => run.spacingSeconds))
  const grid = gridFor(spacingSeconds, bpm)
  const confidence: ChopConfidence = runs.length >= 2 || (hits >= 4 && best.similarity > 0.8) ? 'high' : best.similarity > 0.7 ? 'medium' : 'low'
  const ms = Math.round(spacingSeconds * 1000)
  return {
    hits,
    repeats: hits - 1,
    spacingSeconds,
    sliceSeconds: spacingSeconds,
    grid,
    bpm: grid ? bpm : undefined,
    confidence,
    runs,
    reading: `syllable repeated ${hits}× every ${ms} ms${grid && bpm ? ` (${grid} at ${Math.round(bpm)} BPM)` : ''}`,
  }
}

/** First strong attack in a take, in seconds — where the chopped syllable starts. */
export function firstOnsetSeconds(signal: Float32Array, sampleRate: number): number | undefined {
  const onsets = findOnsets(fineEnvelope(signal, sampleRate))
  return onsets.length ? onsets[0].frame * FRAME : undefined
}

/**
 * Re-plays a chop pattern on the person's own vocal: the first syllable is sliced and
 * repeated at the pattern's spacing with short fades (no clicks), then the take carries on
 * from where that syllable ended — "ma-ma-ma-mala". Returns new samples; the dry take the
 * caller holds is never touched.
 */
export function applyChopPattern(
  signal: Float32Array,
  sampleRate: number,
  pattern: Pick<ChopPattern, 'hits' | 'spacingSeconds'>,
  atSeconds?: number,
): Float32Array {
  const at = atSeconds ?? firstOnsetSeconds(signal, sampleRate)
  if (at === undefined) throw new Error("I couldn't find a clear syllable to chop in that take. Sing one strong syllable first.")
  const start = Math.round(at * sampleRate)
  const slice = Math.round(pattern.spacingSeconds * sampleRate)
  if (start + slice > signal.length) throw new Error('That take is too short for this chop. Give me a longer syllable.')
  const fade = Math.min(Math.round(0.004 * sampleRate), Math.floor(slice / 4))
  const out = new Float32Array(start + slice * pattern.hits + (signal.length - (start + slice)))
  out.set(signal.subarray(0, start), 0)
  for (let hit = 0; hit < pattern.hits; hit++) {
    const offset = start + hit * slice
    for (let i = 0; i < slice; i++) {
      let gain = 1
      if (i < fade) gain = i / fade
      if (i >= slice - fade) gain = Math.min(gain, (slice - 1 - i) / fade)
      out[offset + i] = signal[start + i] * gain
    }
  }
  out.set(signal.subarray(start + slice), start + slice * pattern.hits)
  return out
}
