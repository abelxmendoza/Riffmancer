import { activeTake, clipEnd, clipLength, type Clip } from './project'
import { autoValueAt, type AutoPoint } from './automation'
import type { ChorusRegion } from './chorusClone'

const clamp = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n))
const EPS = 0.002

/** Crossfade neighboring phrases using available source pre-roll, preserving their song timing. */
export function smoothChorusJoins(clips: readonly Clip[], regions: readonly Pick<ChorusRegion, 'start' | 'end'>[]): Clip[] {
  const out = [...clips].sort((a, b) => a.start - b.start).map(c => ({ ...c }))
  for (let i = 1; i < out.length; i++) {
    const left = out[i - 1], right = out[i]
    const boundary = right.start, end = clipEnd(left), gap = boundary - end
    if (!regions.some(r => boundary >= r.start && boundary < r.end) || gap > 0.025 || gap < -0.08) continue
    if (activeTake(left).id === activeTake(right).id && Math.abs((left.start - left.offset) - (right.start - right.offset)) < EPS) continue
    const overlap = Math.max(0, -gap)
    const extra = Math.min(0.025, Math.max(0, right.offset), Math.max(0, right.start), clipLength(left) / 4, clipLength(right) / 4)
    const extend = gap >= -EPS ? Math.min(extra + Math.max(0, gap), Math.max(0, right.offset), Math.max(0, right.start)) : 0
    const cross = overlap || Math.max(0, extend - gap)
    if (cross < 0.005) continue
    if (extend > 0) { const length = clipLength(right); right.start -= extend; right.offset -= extend; right.length = length + extend }
    left.fadeOut = Math.max(left.fadeOut ?? 0, cross)
    right.fadeIn = Math.max(right.fadeIn ?? 0, cross)
  }
  return out
}

export interface ChorusLevel { id: number; start: number; end: number; db: number }
export interface MonoAudio { samples: Float32Array; rate: number }

/** Estimate the level of the user's sung frames only. Silence and very short passages are ignored. */
export function chorusLevels(clips: readonly Clip[], regions: readonly ChorusRegion[], audio: (clip: Clip) => MonoAudio | undefined, automation?: AutoPoint[]): ChorusLevel[] {
  return regions.flatMap(region => {
    const frames: number[] = []
    for (const clip of clips) {
      const from = Math.max(region.start, clip.start), to = Math.min(region.end, clipEnd(clip))
      const source = to > from ? audio(clip) : undefined
      if (!source || source.rate <= 0) continue
      const n = Math.max(1, Math.round(source.rate * 0.04))
      for (let time = from; time + 0.04 <= to; time += 0.04) {
        const start = Math.round((clip.offset + time - clip.start) * source.rate)
        let power = 0
        for (let i = 0; i < n; i += 4) power += (source.samples[start + i] ?? 0) ** 2
        const rms = Math.sqrt(power / Math.ceil(n / 4))
        const db = 20 * Math.log10(Math.max(1e-8, rms))
        if (db > -55 && Number.isFinite(db)) frames.push(db + autoValueAt(automation, time + 0.02))
      }
    }
    if (frames.length < 15) return []
    frames.sort((a, b) => a - b)
    const loud = frames.slice(Math.floor(frames.length * 0.35))
    const db = loud.reduce((sum, value) => sum + value, 0) / loud.length
    return [{ id: region.id, start: region.start, end: region.end, db }]
  })
}

/** Add bounded chorus rides while retaining the existing automation outside each range. */
export function balanceChoruses(points: AutoPoint[] | undefined, levels: ChorusLevel[]): { points: AutoPoint[] | undefined; changes: { id: number; db: number }[] } {
  if (levels.length < 2) return { points, changes: [] }
  const sorted = levels.map(l => l.db).sort((a, b) => a - b)
  const target = (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.ceil((sorted.length - 1) / 2)]) / 2
  const changes = levels.map(l => ({ id: l.id, db: Math.round(clamp(target - l.db, -4, 4) * 10) / 10 }))
  const ramps = levels.flatMap((l, i) => Math.abs(changes[i].db) < 0.3 ? [] : [{ ...l, gain: changes[i].db, edge: Math.min(0.2, (l.end - l.start) / 3) }])
  if (!ramps.length) return { points, changes }
  const times = [...new Set([0, ...(points ?? []).map(p => p.time), ...ramps.flatMap(r => [r.start, r.start + r.edge, r.end - r.edge, r.end])])].sort((a, b) => a - b)
  const out = times.map(time => {
    const delta = ramps.reduce((sum, r) => {
      if (time <= r.start || time >= r.end) return sum
      return sum + r.gain * Math.min(1, (time - r.start) / r.edge, (r.end - time) / r.edge)
    }, 0)
    return { time, db: clamp(autoValueAt(points, time) + delta, -60, 6) }
  })
  return { points: out, changes }
}
