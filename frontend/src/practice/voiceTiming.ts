import { allLines, parseLyrics } from '../lyrics/analyze'
import { syllables, type Dict } from '../lyrics/words'

/**
 * Estimates when each lyric line is sung, from the isolated vocal alone: no speech recognition.
 * Lines get a share of the singing time by syllable count, then each start is pulled onto a nearby
 * place where the voice comes back in, with a preference for real breaks at the start of a section.
 * Always an estimate: singers hold and rush lines, so the UI must let people fix it.
 */

export interface LineToTime {
  syllables: number
  /** 2 at the start of a section, 1 after a blank line, 0 inside a verse. */
  breakBefore: 0 | 1 | 2
}

const FRAME = 0.05
const NEVER = 1e9

export function timeLinesToVoice(lines: LineToTime[], samples: Float32Array, sampleRate: number): number[] | undefined {
  const size = Math.max(1, Math.round(sampleRate * FRAME))
  const count = Math.floor(samples.length / size)
  if (!lines.length || count < 20) return undefined
  const level = new Float64Array(count)
  for (let frame = 0; frame < count; frame++) {
    let sum = 0
    for (let i = frame * size; i < (frame + 1) * size; i++) sum += samples[i] * samples[i]
    level[frame] = 20 * Math.log10(Math.sqrt(sum / size) + 1e-5)
  }
  const loud = [...level].sort((a, b) => a - b)[Math.floor(count * 0.95)]
  if (loud < -70) return undefined

  // Seconds of singing up to each frame, and the silence just before it.
  const sungBefore = new Float64Array(count + 1)
  const silence = new Float64Array(count)
  let quiet = 0
  for (let frame = 0; frame < count; frame++) {
    const singing = level[frame] > loud - 19
    sungBefore[frame + 1] = sungBefore[frame] + (singing ? FRAME : 0)
    silence[frame] = quiet * FRAME
    quiet = singing ? 0 : quiet + 1
  }
  const total = sungBefore[count]

  const range = (from: number, to: number, pick: (a: number, b: number) => number, start: number, list: Float64Array) => {
    let best = start
    for (let i = Math.max(0, from); i < Math.min(count, to); i++) best = pick(best, list[i])
    return best
  }
  // How strongly the voice comes in at each frame: louder just after than just before.
  const entry = new Float64Array(count)
  for (let frame = 0; frame < count; frame++) {
    const before = range(frame - 3, frame + 1, Math.min, Infinity, level)
    const after = range(frame, frame + 5, Math.max, -Infinity, level)
    entry[frame] = Math.min(20, Math.max(0, after - before))
  }
  const spots: number[] = []
  for (let frame = 0; frame < count; frame++) {
    if (entry[frame] < 3 || entry[frame] < range(frame - 2, frame + 3, Math.max, -Infinity, entry)) continue
    if (range(frame, frame + 4, Math.max, -Infinity, level) > loud - 19) spots.push(frame)
  }
  if (spots.length < lines.length) return undefined

  const weights = lines.map((line) => Math.max(1, line.syllables) + 2)
  const unit = total / weights.reduce((sum, weight) => sum + weight, 0)
  const expected = weights.map((weight) => weight * unit)
  const off = (sung: number, index: number) => 4 * Math.log(Math.max(sung, 0.1) / expected[index]) ** 2
  const pull = spots.map((frame) => 0.08 * entry[frame])
  const rest = spots.map((frame) => Math.min(3, range(frame - 1, frame + 4, Math.max, 0, silence)))
  const at = spots.map((frame) => sungBefore[frame])

  let cost = spots.map((_, spot) => at[spot] * 5 - pull[spot])
  const from: Int32Array[] = []
  for (let line = 1; line < lines.length; line++) {
    const next = new Array<number>(spots.length).fill(NEVER)
    const back = new Int32Array(spots.length)
    const breakWeight = 1.5 * [0.2, 0.5, 1][lines[line].breakBefore]
    for (let spot = line; spot < spots.length; spot++) {
      let best = NEVER
      for (let before = spot - 1; before >= line - 1; before--) {
        const sung = at[spot] - at[before]
        if (sung <= 0.5) continue
        if (sung > expected[line - 1] * 6) break
        const candidate = cost[before] + off(sung, line - 1)
        if (candidate < best) { best = candidate; back[spot] = before }
      }
      if (best < NEVER) next[spot] = best - pull[spot] - breakWeight * rest[spot]
    }
    from.push(back)
    cost = next
  }
  let spot = -1
  let best = NEVER
  for (let i = 0; i < spots.length; i++) {
    const end = cost[i] >= NEVER / 2 ? NEVER : cost[i] + off(total - at[i], lines.length - 1)
    if (end < best) { best = end; spot = i }
  }
  if (spot < 0) return undefined
  const times: number[] = []
  for (let line = lines.length - 1; line >= 0; line--) {
    times.unshift(Math.round(spots[spot] * FRAME * 100) / 100)
    if (line) spot = from[line - 1][spot]
  }
  return times
}

/** Sung lines from lyrics text, with where the breaks fall, ready for timeLinesToVoice. */
export function linesToTime(text: string, dict?: Dict): LineToTime[] {
  const sections = parseLyrics(text)
  const starts = new Set(sections.map((section) => section.lines[0]?.index))
  const lines = allLines(sections)
  const out: LineToTime[] = []
  let blank = false
  for (const raw of text.split('\n')) {
    const line = lines[out.length]
    if (!line) break
    if (!raw.trim()) { blank = true; continue }
    if (raw.trim() !== line.text) continue
    out.push({ syllables: line.text.split(/\s+/).reduce((sum, word) => sum + syllables(word, dict), 0), breakBefore: starts.has(line.index) ? 2 : blank ? 1 : 0 })
    blank = false
  }
  return out
}
