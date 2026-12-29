import { lineWindows, type LineWindow } from '../bestLines'
import type { VocalChain } from '../presets'
import { analyzeVocalEffects, type AudioInput, type Confidence, type VocalMatch } from './vocalMatch'

/**
 * Takes workflow, analysis half: split a reference vocal into lines (lyric times when
 * known, otherwise phrases by silence), estimate each line's own effects — one line can
 * be dry, the next chopped and drenched — and keep a per-line plan the singer can tweak
 * or swap presets on before recording their takes through the same chain.
 *
 * Comping the recorded takes is bestLines.ts (every take kept, best line wins, picks
 * overrule). This module only decides what each line should sound like. Estimates with
 * confidence, pattern/settings only: no source audio or words are copied.
 */

export interface LineFx {
  line: number
  window: LineWindow
  /** The line's words, when lyric lines were given. */
  words?: string
  match?: VocalMatch
  /** Chain to monitor/record this line through. Starts as the detected estimate. */
  chain?: VocalChain
  source: 'detected' | 'swapped' | 'tweaked' | 'none'
  /** Preset name when swapped, or the suggested name for the detected sound. */
  presetName: string
}

const FRAME = 0.01
const GAP = 0.35 // silence this long ends a phrase
const MIN_LINE = 0.6
const MAX_LINE = 12

function envelopeDb(signal: Float32Array, sampleRate: number): number[] {
  const size = Math.max(1, Math.round(sampleRate * FRAME))
  const frames: number[] = []
  for (let start = 0; start + size <= signal.length; start += size) {
    let sum = 0
    for (let i = start; i < start + size; i++) sum += signal[i] * signal[i]
    frames.push(10 * Math.log10(Math.max(sum / size, 1e-12)))
  }
  return frames
}

/**
 * Splits a vocal into phrase windows. Lyric line times win when given (aligned with
 * bestLines' windows, breath included); otherwise phrases are cut where the voice
 * stops for a breath, crumbs merged into neighbours, over-long runs cut at their
 * quietest point. Windows sit edge to edge like lineWindows'.
 */
export function splitPhrases(
  signal: Float32Array,
  sampleRate: number,
  lyricTimes: readonly number[] = [],
): LineWindow[] {
  const duration = signal.length / sampleRate
  if (lyricTimes.length) return lineWindows([...lyricTimes].sort((a, b) => a - b), [], duration)
  const env = envelopeDb(signal, sampleRate)
  if (!env.length) return []
  const loud = [...env].sort((a, b) => a - b)[Math.floor(env.length * 0.95)] ?? -120
  if (loud < -70) return []
  const threshold = loud - 35

  const spans: { from: number; to: number }[] = []
  let start: number | undefined
  let quietRun = 0
  for (let i = 0; i < env.length; i++) {
    if (env[i] > threshold) {
      if (start === undefined) start = i
      quietRun = 0
    } else if (start !== undefined) {
      quietRun++
      if (quietRun * FRAME >= GAP) {
        spans.push({ from: start * FRAME, to: (i - quietRun + 1) * FRAME })
        start = undefined
        quietRun = 0
      }
    }
  }
  if (start !== undefined) spans.push({ from: start * FRAME, to: duration })

  // Merge crumbs into the previous phrase; cut over-long runs at the quietest frame.
  const merged: { from: number; to: number }[] = []
  for (const span of spans) {
    const last = merged[merged.length - 1]
    if (last && span.to - span.from < MIN_LINE) last.to = span.to
    else merged.push({ ...span })
  }
  const cut: { from: number; to: number }[] = []
  for (const span of merged) {
    let from = span.from
    while (span.to - from > MAX_LINE) {
      const lo = Math.round((from + MAX_LINE * 0.5) / FRAME)
      const hi = Math.round(Math.min(span.to, from + MAX_LINE) / FRAME)
      let quietest = lo
      for (let i = lo; i < hi; i++) if (env[i] < env[quietest]) quietest = i
      cut.push({ from, to: quietest * FRAME })
      from = quietest * FRAME
    }
    cut.push({ from, to: span.to })
  }
  if (!cut.length) return []
  return cut.map((span, index) => ({
    ...span,
    start: index === 0 ? 0 : Math.max(0, span.from - Math.min(0.4, (span.from - cut[index - 1].to) / 2)),
    end: index === cut.length - 1 ? duration : Math.max(0, cut[index + 1].from - Math.min(0.4, (cut[index + 1].from - span.to) / 2)),
  }))
}

const downgrade = (confidence: Confidence): Confidence => (confidence === 'high' ? 'medium' : 'low')

/**
 * Estimates every line's effects. Short lines borrow a little surrounding context so
 * the matcher has enough to hear, and their confidences drop a step for it — the
 * reading stays labeled an estimate either way.
 */
export function analyzeLineFx(
  input: AudioInput,
  windows: readonly LineWindow[],
  lines: readonly string[] = [],
): LineFx[] {
  const { sampleRate } = input
  const mono = input.channels[0]
  return windows.map((window, line) => {
    const base: LineFx = { line, window, words: lines[line], source: 'none', presetName: `Line ${line + 1}` }
    const wanted = Math.max(window.to - window.from, 3.4)
    const center = (window.from + window.to) / 2
    const from = Math.max(0, Math.min(center - wanted / 2, mono.length / sampleRate - wanted))
    const slice = mono.subarray(Math.floor(from * sampleRate), Math.floor((from + wanted) * sampleRate))
    if (slice.length < sampleRate * 3) return base
    try {
      const match = analyzeVocalEffects({ sampleRate, channels: [slice] })
      const borrowed = wanted > window.to - window.from + 0.05
      if (borrowed) match.traits = match.traits.map((trait) => ({ ...trait, confidence: downgrade(trait.confidence) }))
      return {
        ...base,
        match,
        chain: match.chain,
        source: 'detected' as const,
        presetName: `Line ${line + 1} · ${match.description}`.slice(0, 40),
      }
    } catch {
      return base
    }
  })
}

/** Swap a line onto any preset chain — including one extracted from another song. */
export function swapLinePreset(plan: readonly LineFx[], line: number, name: string, chain: VocalChain): LineFx[] {
  return plan.map((entry) => (entry.line === line ? { ...entry, chain: { ...chain }, source: 'swapped' as const, presetName: name } : entry))
}

/** Tweak one line's settings; other lines keep theirs. */
export function tweakLine(plan: readonly LineFx[], line: number, changes: Partial<VocalChain>): LineFx[] {
  return plan.map((entry) => (entry.line === line && entry.chain
    ? { ...entry, chain: { ...entry.chain, ...changes }, source: 'tweaked' as const }
    : entry))
}

/** One plain line per line, for the panel and for Fret. */
export function describeLineFx(entry: LineFx): string {
  const at = `${entry.window.from.toFixed(1)}–${entry.window.to.toFixed(1)}s`
  if (!entry.match) return `Line ${entry.line + 1} (${at}): couldn't read its effects`
  const chop = entry.match.chop ? `, chop ${entry.match.chop.hits}×/${Math.round(entry.match.chop.spacingSeconds * 1000)}ms` : ''
  return `Line ${entry.line + 1} (${at}): ${entry.match.description}${chop} [${entry.source}]`
}
