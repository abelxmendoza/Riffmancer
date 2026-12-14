import type { PitchTrack } from './pitch'

/**
 * Pitch shifting that keeps the length and the voice's character: TD-PSOLA (time-domain
 * pitch-synchronous overlap-add). The voice is cut into grains two periods long, centred on each
 * vocal-fold pulse, and laid back down closer together (higher) or further apart (lower). Because
 * each grain keeps its own shape, the formants (the vowel and the singer's timbre) stay put, so it
 * doesn't sound like a chipmunk. Unvoiced sound (s, t, breath) passes through untouched.
 */

const UNVOICED_STEP = 0.005

/** Analysis marks: one per period in voiced sound (each phrase starting on a peak); a fixed grid elsewhere. */
export function pitchMarks(samples: Float32Array, rate: number, track: PitchTrack): { at: number; period: number }[] {
  const marks: { at: number; period: number }[] = []
  const hzAt = (position: number) => track.frames[Math.max(0, Math.min(track.frames.length - 1, Math.round((position - (track.frames[0]?.at ?? 0)) / track.hop)))]?.hz ?? 0
  let position = 0
  let voicedRun = false
  while (position < samples.length) {
    const hz = hzAt(position)
    if (hz > 0) {
      const period = rate / hz
      // Marks stay fractional: rounding each one would shorten every period and flatten the pitch.
      let at = position
      if (!voicedRun) {
        at = Math.round(position)
        // A phrase's first mark goes on the biggest peak in the first period; the rest follow the
        // period exactly, which keeps the grains steady (snapping every mark makes them jitter).
        for (let i = at; i <= Math.min(samples.length - 1, at + Math.round(period)); i++) if (Math.abs(samples[i]) > Math.abs(samples[at])) at = i
      }
      marks.push({ at, period })
      position = at + period
      voicedRun = true
    } else {
      const period = rate * UNVOICED_STEP
      marks.push({ at: position, period })
      position += period
      voicedRun = false
    }
  }
  return marks
}

/**
 * Shifts pitch by `ratio(sample)` (2 = an octave up). Every channel uses the same marks and grains,
 * so a stereo take stays in phase.
 */
export function psola(channels: Float32Array[], rate: number, track: PitchTrack, ratio: (at: number) => number): Float32Array[] {
  const length = channels[0]?.length ?? 0
  const marks = pitchMarks(channels[0] ?? new Float32Array(), rate, track)
  const out = channels.map(() => new Float32Array(length))
  const weight = new Float32Array(length)
  if (!marks.length) return channels.map((channel) => channel.slice())
  let k = 0
  let at = marks[0].at
  while (at < length) {
    while (k + 1 < marks.length && Math.abs(marks[k + 1].at - at) <= Math.abs(marks[k].at - at)) k++
    const mark = marks[k]
    const voiced = mark.period !== rate * UNVOICED_STEP
    const shift = voiced ? Math.max(0.5, Math.min(2, ratio(at))) : 1
    const half = Math.max(2, Math.round(mark.period))
    const centre = Math.round(at)
    for (let i = -half; i < half; i++) {
      const source = Math.round(mark.at + (at - centre)) + i
      const target = centre + i
      if (source < 0 || source >= length || target < 0 || target >= length) continue
      const w = 0.5 - 0.5 * Math.cos((Math.PI * (i + half)) / half)
      for (let c = 0; c < channels.length; c++) out[c][target] += channels[c][source] * w
      weight[target] += w
    }
    at += mark.period / shift
  }
  // Undo the overlap's gain so the level matches the original.
  for (let i = 0; i < length; i++) {
    if (weight[i] > 1e-3) for (const channel of out) channel[i] /= Math.max(weight[i], 0.5)
  }
  return out
}
