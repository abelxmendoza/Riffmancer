import { parseLyrics } from '../../lyrics/analyze'
import type { VocalChain } from '../presets'
import { analyzeVocalEffects, type AudioInput } from './vocalMatch'

/** Parameters that can be changed smoothly while the chain is playing. */
export type SectionChanges = Partial<Pick<VocalChain, 'high' | 'compRatio' | 'compThreshold' | 'compAttack' | 'delayTime' | 'delayFeedback' | 'delayMix' | 'reverbMix' | 'chorus' | 'doubler' | 'driveMix' | 'octaveDown' | 'octaveUp'>>
export interface SectionFx {
  label: string
  start: number
  end: number
  changes: SectionChanges
  notes: string[]
}

export interface SectionRange { label: string; start: number; end: number }

/** Use actual karaoke times for named sections when available. Otherwise use time blocks. */
export function sectionRanges(text: string, times: readonly (number | null)[], duration: number, bpm: number, beatsPerBar: number): SectionRange[] {
  if (!Number.isFinite(duration) || duration <= 0) return []
  const sections = parseLyrics(text)
  const lines = sections.flatMap(section => section.lines)
  const valid = lines.length > 0 && times.length === lines.length && times.every((t, i) =>
    t !== null && Number.isFinite(t) && t >= 0 && t < duration && (!i || t > (times[i - 1] ?? Infinity)))
  if (valid && sections.length > 1) {
    const starts = sections.filter(s => s.lines.length).map(s => ({ label: s.name, start: times[s.lines[0].index]! }))
    return starts.map((s, i) => ({ ...s, end: starts[i + 1]?.start ?? duration }))
  }
  const span = Math.max(4, 8 * beatsPerBar * 60 / Math.max(50, bpm))
  return Array.from({ length: Math.ceil(duration / span) }, (_, i) => ({
    label: `Block ${i + 1}`, start: i * span, end: Math.min(duration, (i + 1) * span),
  }))
}

export function sectionAt(plan: readonly SectionFx[] | undefined, seconds: number): SectionFx | undefined {
  return plan?.find(section => seconds >= section.start && seconds < section.end)
}

/** Estimate only effects supported by the evidence. Keep uncertain traits on the track's base chain. */
export function analyzeSections(input: AudioInput, ranges: readonly SectionRange[], options: {
  fast?: boolean
  chooseStart?: (data: Float32Array, rate: number, from: number, to: number, length: number) => number
} = {}): SectionFx[] {
  return ranges.map(range => {
    const result: SectionFx = { ...range, changes: {}, notes: [] }
    // Bound analysis cost and ignore clips too short for the reference estimator.
    const from = Math.max(0, Math.round(range.start * input.sampleRate))
    const to = Math.min(input.channels[0]?.length ?? 0, Math.round(range.end * input.sampleRate))
    const length = Math.min(to - from, Math.round(12 * input.sampleRate))
    if (length < input.sampleRate * 3) { result.notes.push('Too short to estimate'); return result }
    // Choose the most energetic 12-second window, so an intro of silence does not dominate.
    let start = from, best = -1
    if (options.chooseStart) start = options.chooseStart(input.channels[0], input.sampleRate, from, to, length)
    else for (let at = from; at + length <= to; at += Math.max(1, Math.round(input.sampleRate))) {
      let energy = 0
      const data = input.channels[0]
      for (let i = at; i < at + length; i += 64) energy += data[i] ** 2
      if (energy > best) { best = energy; start = at }
    }
    try {
      const match = analyzeVocalEffects({ sampleRate: input.sampleRate, channels: input.channels.map(c => c.subarray(start, start + length)) }, { fast: options.fast })
      const trusted = (id: string) => match.traits.some(t => t.id === id && t.confidence !== 'low')
      if (trusted('echo') && match.chain.delayMix > 0) {
        Object.assign(result.changes, { delayTime: match.chain.delayTime, delayMix: match.chain.delayMix, delayFeedback: match.chain.delayFeedback })
        result.notes.push('Echo estimated')
      } else if (match.chain.delayTime === 'slap' && match.chain.delayMix > 0) {
        Object.assign(result.changes, { delayTime: 'slap', delayMix: Math.min(0.18, match.chain.delayMix), delayFeedback: 0.12 })
        result.notes.push('Possible slapback, low confidence')
      } else { result.changes.delayMix = 0; result.notes.push('No confident echo') }
      if (trusted('reverb')) { result.changes.reverbMix = match.chain.reverbMix; result.notes.push('Room estimated') }
      if (trusted('brightness')) { result.changes.high = Math.max(-6, Math.min(6, match.chain.high)); result.notes.push('Tone estimated') }
      if (trusted('compression')) {
        Object.assign(result.changes, { compRatio: match.chain.compRatio, compThreshold: match.chain.compThreshold, compAttack: match.chain.compAttack })
        result.notes.push('Dynamics estimated')
      }
      // Grit detection is uncertain, so offer a conservative blend when the estimate is strong.
      if (match.chain.drive >= 0.4) {
        result.changes.driveMix = Math.min(0.25, match.chain.driveMix)
        result.notes.push('Possible grit, low confidence')
      }
      if (trusted('width') && input.channels.length > 1) {
        Object.assign(result.changes, { chorus: match.chain.chorus, doubler: match.chain.doubler })
        result.notes.push('Width estimated')
      }
    } catch { result.notes.push('No clear vocal to analyze') }
    return result
  })
}
