import type { VocalChain } from '../presets'
import type { SectionFx, SectionChanges } from './sectionFx'
import { voiceDistance, voicePrint, type VoicePrint } from './singerMatch'
import { readTimeline, readTakes, type QualityWindow, type TimelineSource } from './sectionQuality'

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))
const round = (n: number) => Math.round(n * 10) / 10

export interface FxSuggestion {
  plan: SectionFx[]
  passages: { label: string; start: number; before: number; after: number; changed: boolean }[]
}

/** Small, bounded changes to controls the live section graph can actually automate. */
export function fxCandidates(base: VocalChain, heard: VoicePrint, target: VoicePrint): SectionChanges[] {
  const highDelta = ((target.tone[4] - heard.tone[4]) + (target.tone[5] - heard.tone[5]) + (target.tone[6] - heard.tone[6])) / 3
  const punchDelta = heard.punch - target.punch
  return [0.35, 0.7].map(strength => {
    const changes: SectionChanges = {
      high: round(clamp(base.high + clamp(highDelta * strength, -4, 4), -12, 12)),
      compRatio: round(clamp(base.compRatio * (1 + clamp(punchDelta * strength * 0.12, -0.4, 0.6)), 1, 12)),
    }
    // Only adjust room when both signals contain measurable tails.
    if (heard.tail !== undefined && target.tail !== undefined) {
      changes.reverbMix = Math.round(clamp(base.reverbMix + clamp((target.tail - heard.tail) * strength * 0.012, -0.12, 0.12), 0, 0.6) * 100) / 100
    }
    return changes
  })
}

export function acceptableFx(before: number, after: number, rendered: Float32Array): boolean {
  if (!Number.isFinite(before) || !Number.isFinite(after) || before - after < 0.35) return false
  for (const sample of rendered) if (!Number.isFinite(sample) || Math.abs(sample) >= 0.99) return false
  return true
}

/** Audition candidates through the same engine as playback. Keep the current settings when none wins. */
export async function suggestSectionFx(
  windows: QualityWindow[], guide: TimelineSource, chain: VocalChain, plan: SectionFx[],
  render: (chain: VocalChain, samples: Float32Array<ArrayBuffer>, rate: number) => Promise<Float32Array>,
  progress?: (done: number, total: number) => void,
): Promise<FxSuggestion> {
  const rate = 24000
  const next = plan.map(s => ({ ...s, changes: { ...s.changes }, notes: [...s.notes] }))
  const passages: FxSuggestion['passages'] = []
  for (const window of windows) {
    const section = next.find(s => window.start >= s.start && window.start < s.end)
    if (!section) continue
    const base = { ...chain, ...section.changes, drive: chain.drive || (section.changes.driveMix ? 0.35 : 0) }
    const dry = readTakes(window.takes, window.start, window.end, rate)
    const target = voicePrint(readTimeline(guide, window.start, window.end, rate), rate)
    const heard = voicePrint(await render(base, dry, rate), rate)
    const before = voiceDistance(heard, target)
    let best = before
    let chosen: SectionChanges | undefined
    for (const changes of fxCandidates(base, heard, target)) {
      const audio = await render({ ...base, ...changes }, dry, rate)
      const distance = voiceDistance(voicePrint(audio, rate), target)
      if (distance < best && acceptableFx(before, distance, audio)) { best = distance; chosen = changes }
    }
    if (chosen) {
      section.changes = { ...section.changes, ...chosen }
      section.notes = [...section.notes.filter(n => n !== 'Fret suggestion'), 'Fret suggestion']
    }
    passages.push({ label: section.label, start: window.start, before, after: best, changed: Boolean(chosen) })
    progress?.(passages.length, windows.length)
  }
  return { plan: next, passages }
}
