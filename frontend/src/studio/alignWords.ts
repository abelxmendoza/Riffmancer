import { allLines, parseLyrics } from '../lyrics/analyze'
import type { SpeechChunk } from './vocalTranscript'
import type { KnownWords } from './voiceNotes'
import { refineWordStart, type Onset } from './acousticTiming'

export interface AlignmentDiagnostics {
  matchedWords: number; totalWords: number; anchoredLines: number; totalLines: number
  refinedWords: number; meanShiftMs: number; discardedChunks: number
}
export interface WordAlignment { times: number[]; words: KnownWords[]; coverage: number; uncertainLines: number[]; diagnostics: AlignmentDiagnostics; warning?: string }
export type AlignmentReport = { ok: true; alignment: WordAlignment } | { ok: false; reason: string; diagnostics?: AlignmentDiagnostics }

/** Keep relative word highlights inside a line after a reviewer edits its start. */
export function fitWordTimes(times: readonly number[], words: readonly KnownWords[], duration: number): KnownWords[] {
  return words.map((line, index) => {
    const available = Math.max(0, (times[index + 1] ?? duration) - times[index] - 0.01)
    const last = Math.max(0, ...line.at)
    const scale = last > available ? available / last : 1
    return { ...line, at: line.at.map(at => Math.round(at * scale * 100) / 100) }
  })
}

/** Match the supplied lyrics in order to word timestamps from the isolated vocal.
 * Missing lines are interpolated only when most lines have recognized anchors.
 * All results remain estimates, especially for sung or repeated words.
 */
export function alignWords(text: string, chunks: readonly SpeechChunk[], origin: number, length: number, onsets: readonly Onset[] = []):
  WordAlignment | undefined {
  const report = inspectAlignment(text, chunks, origin, length, onsets)
  return report.ok ? report.alignment : undefined
}

export function inspectAlignment(text: string, chunks: readonly SpeechChunk[], origin: number, length: number, onsets: readonly Onset[] = []): AlignmentReport {
  if (!Number.isFinite(origin) || origin < 0 || !Number.isFinite(length) || length <= 0)
    return { ok: false, reason: 'The guide clip has an invalid timeline range.' }
  const lines = allLines(parseLyrics(text))
  const tokens = (s: string) => s.toLowerCase().replace(/[’']/g, '').match(/[\p{L}\p{N}]+/gu) ?? []
  const wanted = lines.flatMap((line, index) => line.text.split(/\s+/).filter(Boolean).map((raw, position) => ({
    word: tokens(raw).join(''), line: index, position,
  })).filter(item => item.word))
  let refinedWords = 0, shift = 0
  const heard = chunks.flatMap(chunk => {
    const at = chunk.timestamp[0]
    const words = tokens(chunk.text)
    if (at === null || !Number.isFinite(at) || at < 0 || at >= length || words.length !== 1) return []
    const refined = refineWordStart(at, onsets)
    if (refined !== at) { refinedWords++; shift += Math.abs(refined - at) }
    return [{ word: words[0], at: refined }]
  }).sort((a, b) => a.at - b.at)
  const width = heard.length + 1
  if (!wanted.length || !heard.length) return { ok: false, reason: 'No usable timed words were found. Check the guide stem and lyric language.' }
  if ((wanted.length + 1) * width > 2_000_000) return { ok: false, reason: 'This song is too long for one alignment pass. Split the guide into shorter sections.' }
  // Affine gaps favor coherent phrases over scattered matches on common words.
  // Trace bits 0..1 select the best path, bits 2 and 3 continue a gap.
  const scores = new Float32Array((wanted.length + 1) * width)
  const vertical = new Float32Array(scores.length).fill(-Infinity)
  const horizontal = new Float32Array(scores.length).fill(-Infinity)
  const steps = new Uint8Array(scores.length)
  const open = 2.5, extend = 0.35
  for (let i = 1; i <= wanted.length; i++) {
    scores[i * width] = vertical[i * width] = -open - (i - 1) * extend
    steps[i * width] = 2 | (i > 1 ? 4 : 0)
  }
  for (let i = 1; i <= wanted.length; i++) for (let j = 1; j <= heard.length; j++) {
    const p = i * width + j
    const upOpen = scores[p - width] - open, upExtend = vertical[p - width] - extend
    const leftOpen = scores[p - 1] - open, leftExtend = horizontal[p - 1] - extend
    vertical[p] = Math.max(upOpen, upExtend)
    horizontal[p] = Math.max(leftOpen, leftExtend)
    let best = vertical[p] >= horizontal[p] ? vertical[p] : horizontal[p]
    let step = vertical[p] >= horizontal[p] ? 2 : 3
    if (wanted[i - 1].word === heard[j - 1].word) {
      // Reward consecutive words and mildly prefer nearby repeated occurrences.
      const proximity = 1 - Math.abs((i - 1) / wanted.length - heard[j - 1].at / length)
      const adjacent = i > 1 && j > 1 && (steps[p - width - 1] & 3) === 1
      const match = scores[p - width - 1] + 2 + (adjacent ? 1.5 : 0) + 0.05 * proximity
      if (match > best) { best = match; step = 1 }
    }
    scores[p] = best
    steps[p] = step | (upExtend > upOpen ? 4 : 0) | (leftExtend > leftOpen ? 8 : 0)
  }
  const hits = new Map<number, { at: number; position: number; observed: number }[]>()
  let i = wanted.length, j = heard.length, count = 0, state = 0
  while (i && j) {
    const trace = steps[i * width + j]
    const step = state || (trace & 3)
    if (step === 1) {
      const word = wanted[i - 1]
      hits.set(word.line, [...(hits.get(word.line) ?? []), { at: heard[j - 1].at, position: word.position, observed: j - 1 }])
      count++; i--; j--; state = 0
    } else if (step === 2) { i--; state = trace & 4 ? 2 : 0 }
    else { j--; state = trace & 8 ? 3 : 0 }
  }
  const coverage = count / wanted.length
  const diagnostics: AlignmentDiagnostics = { matchedWords: count, totalWords: wanted.length, anchoredLines: hits.size,
    totalLines: lines.length, refinedWords, meanShiftMs: refinedWords ? Math.round(shift * 1000 / refinedWords) : 0,
    discardedChunks: chunks.length - heard.length }
  if (coverage < 0.6 || hits.size < Math.ceil(lines.length * 0.8))
    return { ok: false, reason: `Only ${Math.round(coverage * 100)}% of words matched and ${hits.size}/${lines.length} lines had anchors. Existing timing was kept.`, diagnostics }
  const starts: (number | undefined)[] = lines.map((_, index) => {
    const anchors = hits.get(index)
    if (!anchors?.length) return undefined
    const first = anchors.reduce((a, b) => a.position < b.position ? a : b)
    // A missing first word has no exact timestamp. Limit the estimate to 0.6 s.
    return Math.max(0, first.at - Math.min(0.6, first.position * 0.2))
  })
  let previous = -1
  for (let index = 0; index <= starts.length; index++) {
    if (index < starts.length && starts[index] === undefined) continue
    const left = previous < 0 ? 0 : starts[previous]!
    const right = index === starts.length ? length : starts[index]!
    if (right <= left && index > previous + 1) return { ok: false, reason: 'The detected words leave no room for a missing line.', diagnostics }
    for (let fill = previous + 1; fill < index; fill++)
      starts[fill] = left + (right - left) * (fill - previous) / (index - previous)
    previous = index
  }
  const times = starts.map(at => Math.round((origin + at!) * 100) / 100)
  if (times.some((at, index) => !Number.isFinite(at) || at < origin || (index > 0 && at <= times[index - 1])))
    return { ok: false, reason: 'The detected line starts overlap or fall outside the guide clip.', diagnostics }
  const words = lines.map((line, index): KnownWords => {
    const parts = line.text.split(/\s+/).filter(Boolean)
    const anchors = hits.get(index) ?? []
    const from = times[index] - origin
    const until = Math.min(length, (times[index + 1] ?? origin + length) - origin, from + 9)
    const positions = parts.map((_, position) => anchors.find(hit => hit.position === position)?.at)
    if (positions.length) positions[0] = from
    let last = 0
    for (let p = 1; p <= positions.length; p++) {
      if (p < positions.length && positions[p] === undefined) continue
      const right = p === positions.length ? until : positions[p]!
      for (let k = last + 1; k < p; k++)
        positions[k] = positions[last]! + (right - positions[last]!) * (k - last) / (p - last)
      last = p
    }
    return { text: line.text, at: positions.map(at => Math.round(Math.max(0, at! - from) * 100) / 100) }
  })
  // Isolated matches on common words are easy to confuse in a chorus.
  const normalizedLines = lines.map(line => tokens(line.text).join(' '))
  const uncertainLines = lines.flatMap((_, index) => {
    const anchors = hits.get(index) ?? []
    const coherent = anchors.some(a => anchors.some(b => b.position === a.position + 1 && b.observed === a.observed + 1))
    const repeated = normalizedLines.some((line, i) => i !== index && line === normalizedLines[index])
    return coherent && !repeated ? [] : [index]
  })
  return { ok: true, alignment: { times, words, coverage, uncertainLines, diagnostics } }
}
