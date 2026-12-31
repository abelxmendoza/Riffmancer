import type { LineToTime } from './voiceTiming'

/**
 * Estimates line starts from an isolated lead stem. Uses energy, high-frequency attacks and
 * pauses across all channels, then fits the lines in order by syllable count. This does not
 * recognize words. The result remains editable and should be checked against the recording.
 */
export function alignLyricsToVoice(lines: readonly LineToTime[], channels: readonly Float32Array[], rate: number): number[] | undefined {
  if (!lines.length || !channels.length || !Number.isFinite(rate) || rate <= 0) return undefined
  const size = Math.max(1, Math.round(rate * 0.05))
  const frames = Math.floor(Math.min(...channels.map(channel => channel.length)) / size)
  if (frames < 20) return undefined
  const dt = size / rate
  const energy = new Float64Array(frames)
  const attack = new Float64Array(frames)
  // Sample every fourth point. Pool channel power, avoiding phase cancellation in stereo.
  for (let f = 0; f < frames; f++) {
    let power = 0, high = 0, n = 0
    for (const channel of channels) {
      let prev = channel[f * size] || 0
      for (let i = f * size + 4; i < (f + 1) * size; i += 4) {
        const sample = channel[i]
        power += sample * sample
        high += (sample - prev) ** 2
        prev = sample
        n++
      }
    }
    energy[f] = Math.sqrt(power / Math.max(1, n))
    attack[f] = Math.sqrt(high / Math.max(1, n))
  }
  const sorted = Array.from(energy).sort((a, b) => a - b)
  const loud = sorted[Math.floor(frames * 0.95)]
  if (loud < 0.0001) return undefined
  const floor = sorted[Math.floor(frames * 0.15)]
  const threshold = Math.max(0.0003, loud * 0.085, Math.min(loud * 0.24, floor * 2.2))
  const active = new Uint8Array(frames)
  const sung = new Float64Array(frames + 1)
  const quiet = new Float64Array(frames)
  let silence = 0
  for (let f = 0; f < frames; f++) {
    const smooth = Math.max(energy[f], ((energy[Math.max(0, f - 2)] + energy[Math.max(0, f - 1)] + energy[f]) / 3))
    active[f] = smooth >= threshold ? 1 : 0
    quiet[f] = silence * dt
    sung[f + 1] = sung[f] + active[f] * dt
    silence = active[f] ? 0 : silence + 1
  }
  const total = sung[frames]
  if (total < lines.length * 0.22) return undefined

  const candidates: { frame: number; at: number; onset: number; rest: number }[] = []
  for (let f = 0; f < frames; f++) {
    if (!active[f]) continue
    const previous = Math.max(0, f - 3)
    const before = Math.max(energy[previous], energy[Math.max(0, f - 1)], 0.00001)
    const after = Math.max(energy[f], energy[Math.min(frames - 1, f + 1)])
    const highBefore = Math.max(attack[previous], attack[Math.max(0, f - 1)], 0.00001)
    const rise = Math.max(0, Math.log((after + 0.00001) / before))
    const consonant = Math.max(0, Math.log((attack[f] + 0.00001) / highBefore))
    const rest = Math.max(quiet[f], quiet[Math.min(frames - 1, f + 1)])
    const onset = Math.min(1.5, rise * 0.7 + consonant * 0.3 + Math.min(rest, 0.7))
    // Keep attacks and regularly spaced fallback points for legato lines.
    if (rest > 0.1 || onset > 0.35 || f % 4 === 0) candidates.push({ frame: f, at: sung[f], onset, rest })
  }
  if (candidates.length < lines.length) return undefined
  const weights = lines.map(line => Math.max(1, line.syllables) + 2)
  const unit = total / weights.reduce((sum, weight) => sum + weight, 0)
  const expected = weights.map(weight => weight * unit)
  const distance = (actual: number, goal: number) => 4 * Math.log(Math.max(actual, 0.05) / goal) ** 2
  const reward = (i: number, line: number) => candidates[i].onset * 0.8 + Math.min(candidates[i].rest, 4) * [0.15, 0.45, 1.5][lines[line].breakBefore]
  let cost = candidates.map((c, i) => c.at * 3 - reward(i, 0))
  const back: Int32Array[] = []
  for (let line = 1; line < lines.length; line++) {
    const next = new Float64Array(candidates.length).fill(Infinity)
    const prev = new Int32Array(candidates.length).fill(-1)
    for (let i = line; i < candidates.length; i++) {
      for (let j = i - 1; j >= line - 1; j--) {
        const span = candidates[i].at - candidates[j].at
        if (span > expected[line - 1] * 5 + 1) break
        if (span < 0.18 || !Number.isFinite(cost[j])) continue
        const value = cost[j] + distance(span, expected[line - 1]) - reward(i, line)
        if (value < next[i]) { next[i] = value; prev[i] = j }
      }
    }
    cost = Array.from(next)
    back.push(prev)
  }
  let best = Infinity, at = -1
  for (let i = 0; i < candidates.length; i++) {
    const value = cost[i] + distance(total - candidates[i].at, expected[lines.length - 1])
    if (value < best) { best = value; at = i }
  }
  if (at < 0) return undefined
  const times = new Array<number>(lines.length)
  for (let line = lines.length - 1; line >= 0; line--) {
    times[line] = Math.round(candidates[at].frame * dt * 100) / 100
    if (line) at = back[line - 1][at]
    if (line && at < 0) return undefined
  }
  return times
}

/** One of your recorded takes: where its first sample sits in the song, and its audio. */
export interface SungTake {
  start: number
  channel: Float32Array
  rate: number
  /** Recorded to redo just this line. These don't help place the other lines, so they're skipped. */
  only?: number
}

/**
 * Line starts from your own singing. The longest take is used first, and other takes fill in only
 * the parts of the song it doesn't cover, so one voice is heard at a time. Only the lines that fall
 * where you sang are moved; the rest keep their times. Returns undefined when there's too little singing.
 */
export function alignLinesToMyTakes(lines: readonly LineToTime[], times: readonly (number | undefined)[], takes: readonly SungTake[]): { times: number[]; moved: number } | undefined {
  const full = takes.filter(take => take.only === undefined && take.channel.length > 0 && take.rate > 0)
    .sort((a, b) => b.channel.length / b.rate - a.channel.length / a.rate)
  if (!full.length || !lines.length) return undefined
  const rate = full[0].rate
  // Song-time spans each take is used for, so takes never overlap.
  const used: { take: SungTake; from: number; to: number }[] = []
  for (const take of full) {
    let pieces = [{ from: Math.max(0, take.start), to: take.start + take.channel.length / take.rate }]
    for (const span of used) {
      pieces = pieces.flatMap(piece => {
        if (span.to <= piece.from || span.from >= piece.to) return [piece]
        return [{ from: piece.from, to: span.from }, { from: span.to, to: piece.to }].filter(part => part.to - part.from > 0.05)
      })
    }
    for (const piece of pieces) if (piece.to - piece.from > 0.05) used.push({ take, ...piece })
  }
  if (!used.length) return undefined
  const known = times.slice(0, lines.length)
  const timed = known.some(time => typeof time === 'number')
  // Parts of the song you sang straight through. Takes that touch join into one part.
  used.sort((x, y) => x.from - y.from)
  const regions: { from: number; to: number }[] = []
  for (const span of used) {
    const last = regions[regions.length - 1]
    if (last && span.from - last.to < 1) last.to = Math.max(last.to, span.to)
    else regions.push({ from: span.from, to: span.to })
  }
  // With no times yet, every line is placed in all of your singing.
  if (!timed) regions.splice(0, regions.length, { from: regions[0].from, to: regions[regions.length - 1].to })
  const next = known.map((time, index) => time ?? (index ? undefined : 0)) as number[]
  let moved = 0, claimed = -1
  for (const region of regions) {
    // The lines that fall inside this part. Lines in gaps you didn't sing keep their times.
    let a = 0, b = lines.length - 1
    if (timed) {
      const inside = known.map((time, index) => (index > claimed && typeof time === 'number' && time >= region.from - 1.5 && time < region.to - 1 ? index : -1)).filter(index => index >= 0)
      if (!inside.length) continue
      a = inside[0]; b = inside[inside.length - 1]
    }
    const mono = new Float32Array(Math.ceil((region.to - region.from) * rate))
    for (const span of used) {
      if (span.to <= region.from || span.from >= region.to) continue
      const first = Math.max(0, Math.floor((span.from - region.from) * rate))
      const last = Math.min(mono.length, Math.floor((span.to - region.from) * rate))
      for (let i = first; i < last; i++) {
        const source = Math.floor(((region.from + i / rate) - span.take.start) * span.take.rate)
        mono[i] = span.take.channel[source] ?? 0
      }
    }
    const found = alignLyricsToVoice(lines.slice(a, b + 1), [mono], rate)
    if (!found) continue
    for (let i = 0; i < found.length; i++) next[a + i] = Math.round((found[i] + region.from) * 100) / 100
    moved += b - a + 1
    claimed = b
  }
  if (!moved) return undefined
  // Keep every line in order where your singing meets the lines around it.
  for (let i = 1; i < next.length; i++) {
    if (typeof next[i] === 'number' && typeof next[i - 1] === 'number' && next[i] < next[i - 1] + 0.3) next[i] = Math.round((next[i - 1] + 0.3) * 100) / 100
  }
  return { times: next, moved }
}
