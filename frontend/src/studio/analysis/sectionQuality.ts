import { voiceDistance, voicePrint } from './singerMatch'
import type { SectionRange } from './sectionFx'

export interface SampleSource { sampleRate: number; channels: Float32Array[] }
export interface TimelineSource extends SampleSource { start: number; offset: number; length: number }
export interface QualityWindow { label: string; start: number; end: number; takes: TimelineSource[] }
export interface QualityResult { label: string; start: number; end: number; before: number; after: number; levelGap: number }
export interface QualityReport { mode: 'section' | 'global'; results: QualityResult[] }

function sampleAt(source: SampleSource, seconds: number): number {
  const at = seconds * source.sampleRate
  if (at < 0 || !source.channels.length) return 0
  const i = Math.floor(at), fraction = at - i
  let value = 0
  for (const channel of source.channels) {
    value += (channel[i] ?? 0) * (1 - fraction) + (channel[i + 1] ?? channel[i] ?? 0) * fraction
  }
  return value / source.channels.length
}

export function readTimeline(source: TimelineSource, start: number, end: number, rate: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(Math.max(0, Math.round((end - start) * rate)))
  for (let i = 0; i < out.length; i++) {
    const time = start + i / rate
    if (time >= source.start && time < source.start + source.length) out[i] = sampleAt(source, source.offset + time - source.start)
  }
  return out
}

/** Read the picked lines together, including gaps between short clips. */
export function readTakes(takes: TimelineSource[], start: number, end: number, rate: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(Math.max(0, Math.round((end - start) * rate)))
  for (const take of takes) {
    const from = Math.max(start, take.start), to = Math.min(end, take.start + take.length)
    if (to <= from) continue
    const first = Math.max(0, Math.round((from - start) * rate))
    const part = readTimeline(take, from, to, rate)
    for (let i = 0; i < part.length && first + i < out.length; i++) out[first + i] += part[i]
  }
  return out
}

function framePower(source: TimelineSource, time: number): number {
  if (time < source.start || time >= source.start + source.length) return 0
  let power = 0
  for (let i = 0; i < 8; i++) power += sampleAt(source, source.offset + time - source.start + i / 12000) ** 2
  return power / 8
}

/** Pick a shared voiced interval in each section, including passages made of short picked lines. */
export function qualityWindows(guide: TimelineSource, takes: TimelineSource[], ranges: readonly SectionRange[], limit = 8): QualityWindow[] {
  const windows: QualityWindow[] = []
  for (const range of ranges) {
    let best: QualityWindow | undefined, bestScore = 0
    const from = Math.max(range.start, guide.start), to = Math.min(range.end, guide.start + guide.length)
    const length = Math.min(5, to - from)
    if (length < 2) continue
    const relevant = takes.filter(t => t.start < to && t.start + t.length > from)
    if (!relevant.length) continue
    const starts: number[] = []
    for (let t = from; t + length <= to + 1e-6; t += 1) starts.push(t)
    starts.push(to - length)
    for (const start of starts) {
      let score = 0, voiced = 0
      for (let t = start; t < start + length; t += 0.04) {
        const a = framePower(guide, t)
        const b = relevant.reduce((sum, take) => sum + framePower(take, t), 0)
        if (a > 1e-5 && b > 1e-5) { score += Math.min(a, b); voiced += 0.04 }
      }
      if (voiced >= 0.6 && score > bestScore) {
        bestScore = score
        best = { label: range.label, start, end: start + length, takes: relevant }
      }
    }
    if (best) windows.push(best)
  }
  if (windows.length <= limit) return windows
  if (limit <= 1) return [windows[0]]
  return Array.from({ length: limit }, (_, i) => windows[Math.round(i * (windows.length - 1) / (limit - 1))])
}

export function compareWindow(window: QualityWindow, guide: TimelineSource, before: Float32Array, after: Float32Array, rate: number): QualityResult {
  const target = voicePrint(readTimeline(guide, window.start, window.end, rate), rate)
  const first = voicePrint(before, rate), last = voicePrint(after, rate)
  return { label: window.label, start: window.start, end: window.end, before: voiceDistance(first, target), after: voiceDistance(last, target), levelGap: last.level - target.level }
}
