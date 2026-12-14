import type { MixPart } from '../beatmaker/engine/types'
import type { DrumVoice } from '../beatmaker/genres'
import { renderPart } from '../song/export/render'
import type { Section, SongSpec } from '../song/spec'
import { bandLevels, integratedLoudness, SILENT } from './measure'
import { masterGainFor, planMix, type PartAnalysis, type SongMix } from './plan'

/**
 * The self-fixing mix: renders the song's busiest part offline (each instrument on its own),
 * measures loudness and spectrum, plans levels and EQ, renders again with the fixes to measure
 * the whole mix, and sets the master to release loudness. Runs in the browser, a few seconds.
 */

const PARTS: MixPart[] = ['drums', 'bass', 'chords', 'lead']

/** The section with the most going on (most parts, most energy, a chorus if it ties), up to 8 bars. */
export function busiestExcerpt(song: SongSpec): SongSpec {
  const score = (section: Section) => PARTS.filter((part) => section.parts[part]).length * 10 + section.energy * 3 + (section.kind === 'chorus' ? 1 : 0)
  const best = [...song.sections].sort((a, b) => score(b) - score(a))[0]
  return { ...song, sections: [{ ...best, bars: Math.min(8, best.bars), fill: false }] }
}

const channelsOf = (buffer: AudioBuffer) => Array.from({ length: buffer.numberOfChannels }, (_, channel) => buffer.getChannelData(channel))

export interface AutoMixResult {
  song: SongSpec
  mix: SongMix
}

export async function autoMix(song: SongSpec, options: { samples?: Partial<Record<DrumVoice, AudioBuffer>>; onStage?: (text: string) => void } = {}): Promise<AutoMixResult> {
  const excerpt = busiestExcerpt(song)
  const playing = PARTS.filter((part) => excerpt.sections[0].parts[part] && (song.levels[part] ?? 1) > 0)
  // 1. Each part alone, at full level and no EQ, so the measurements are the instruments themselves.
  const raw: SongSpec = { ...excerpt, levels: { drums: 1, bass: 1, chords: 1, lead: 1 }, mix: undefined }
  const analysis: Partial<Record<MixPart, PartAnalysis>> = {}
  for (const part of playing) {
    options.onStage?.(`Listening to the ${part === 'lead' ? 'melody' : part}…`)
    const buffer = await renderPart(raw, part, options.samples, 0.5)
    const channels = channelsOf(buffer)
    analysis[part] = { lufs: integratedLoudness(channels, buffer.sampleRate), bands: bandLevels(channels, buffer.sampleRate) }
  }
  const plan = planMix(analysis, song.genreId, song.levels)

  // 2. The mix with the fixes, to set the master loudness.
  options.onStage?.('Checking the whole mix…')
  const fixed: SongSpec = { ...excerpt, levels: plan.levels, mix: { eq: plan.eq, masterDb: 0, notes: [] } }
  // One at a time: an offline render swaps Tone's audio context while it runs.
  const stems: AudioBuffer[] = []
  for (const part of playing) stems.push(await renderPart(fixed, part, options.samples, 0.5))
  let lufs = SILENT
  if (stems.length) {
    const length = Math.max(...stems.map((stem) => stem.length))
    const sum = [0, 1].map((channel) => {
      const data = new Float32Array(length)
      for (const stem of stems) { const source = stem.getChannelData(Math.min(channel, stem.numberOfChannels - 1)); for (let i = 0; i < source.length; i++) data[i] += source[i] }
      return data
    })
    lufs = integratedLoudness(sum, stems[0].sampleRate)
  }
  const masterDb = masterGainFor(lufs)
  const mix: SongMix = { eq: plan.eq, masterDb, lufs: Math.round((lufs + masterDb) * 10) / 10, notes: plan.notes }
  return { song: { ...song, levels: plan.levels, mix }, mix }
}
