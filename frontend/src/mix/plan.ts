import type { MixPart } from '../beatmaker/engine/types'
import { BANDS, bandAt, hzLabel, SILENT } from './measure'

/**
 * Mix decisions from measurements, the way an engineer would make them:
 * 1. Balance: set each part's loudness relative to the drums, per genre (guitars up front in metal,
 *    bass leading in drum and bass and post punk).
 * 2. Low end: the kick and bass both live around 50–120 Hz. Where they pile up in the same band, the
 *    bass gets a small dip right at the kick's note so both are heard.
 * 3. Clean-up: guitars, keys and melodies rarely need anything under ~110 Hz; cutting it there
 *    stops them muddying the bass. Everything gets a rumble filter.
 * 4. Mud and harshness: a band where the whole mix piles up (low mids 200–500 Hz) or where the
 *    melody and chords fight (presence, 1–5 kHz) gets a small dip on the part that crowds it.
 * 5. Release loudness: the master is set so the song measures about -14 LUFS.
 */

export interface PartEq {
  /** High-pass (low cut) frequency in Hz. */
  lowCut: number
  /** One bell cut: centre Hz, gain in dB (negative), width Q. */
  dip?: { hz: number; db: number; q: number }
}

export interface SongMix {
  eq: Partial<Record<MixPart, PartEq>>
  /** Gain on the whole mix, in dB, to reach the release loudness. */
  masterDb: number
  /** Measured loudness of the mixed excerpt after the master gain, in LUFS. */
  lufs?: number
  /** What changed, in plain words, for Fret to say. */
  notes: string[]
}

export interface PartAnalysis {
  /** Integrated loudness of the part alone at level 1 and no EQ. */
  lufs: number
  /** 1/3-octave band levels in dB (see BANDS). */
  bands: number[]
}

export const RELEASE_LUFS = -14
const PARTS: MixPart[] = ['drums', 'bass', 'chords', 'lead']
const NAMES: Record<MixPart, string> = { drums: 'drums', bass: 'bass', chords: 'chords', lead: 'melody' }

type Targets = Record<Exclude<MixPart, 'drums'>, number>
const DEFAULT_TARGETS: Targets = { bass: -2, chords: -3, lead: -4 }
/** Loudness of each part relative to the drums, in dB. */
export const GENRE_TARGETS: Record<string, Targets> = {
  metal: { bass: -3, chords: 0, lead: -3 },
  punk: { bass: -2, chords: -1, lead: -3 },
  shoegaze: { bass: -3, chords: 0, lead: -4 },
  'post-punk': { bass: -1, chords: -4, lead: -3 },
  'drum-and-bass': { bass: 0, chords: -6, lead: -5 },
  reggaeton: { bass: -1, chords: -6, lead: -4 },
  phonk: { bass: 0, chords: -6, lead: -3 },
  'boom-bap': { bass: -2, chords: -5, lead: -4 },
  house: { bass: -2, chords: -4, lead: -3 },
  ebm: { bass: -1, chords: -4, lead: -3 },
  darksynth: { bass: -2, chords: -3, lead: -3 },
  darkwave: { bass: -2, chords: -4, lead: -3 },
  norteno: { bass: -2, chords: -3, lead: -1 },
}
/**
 * Integrated loudness averages over 400 ms, so short drum hits read about 4 LU quieter than they
 * sound next to sustained guitars and synths. Balance uses the drums' level plus this.
 */
export const DRUM_OFFSET = 4
const BASS_LED = new Set(['drum-and-bass', 'reggaeton', 'phonk'])

const toDb = (gain: number) => (gain > 0 ? 20 * Math.log10(gain) : -Infinity)
const toGain = (db: number) => Math.pow(10, db / 20)
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value))
const round1 = (value: number) => Math.round(value * 10) / 10

function peakBand(bands: number[], lowHz: number, highHz: number): number {
  let best = -1
  for (let i = 0; i < BANDS.length; i++) {
    if (BANDS[i] < lowHz || BANDS[i] > highHz) continue
    if (best < 0 || bands[i] > bands[best]) best = i
  }
  return best
}

/** Share of a part's energy below a frequency (0–1). */
function shareBelow(bands: number[], hz: number): number {
  let below = 0, total = 0
  bands.forEach((db, index) => { const power = Math.pow(10, db / 10); total += power; if (BANDS[index] < hz) below += power })
  return total > 0 ? below / total : 0
}

export interface MixPlan {
  levels: Record<MixPart, number>
  eq: Partial<Record<MixPart, PartEq>>
  notes: string[]
}

export function planMix(analysis: Partial<Record<MixPart, PartAnalysis>>, genreId: string, current: Record<MixPart, number>): MixPlan {
  const present = PARTS.filter((part) => (analysis[part]?.lufs ?? SILENT) > SILENT + 10)
  const levels = { ...current }
  const eq: Partial<Record<MixPart, PartEq>> = {}
  const notes: string[] = []
  if (!present.length) return { levels, eq, notes: ['There was nothing loud enough to measure, so I left the mix alone.'] }

  // 1. Balance against the drums (or the loudest-anchored part when there are no drums).
  const targets = { drums: 0, ...(GENRE_TARGETS[genreId] ?? DEFAULT_TARGETS) }
  const anchor = present.includes('drums') ? 'drums' : present[0]
  const gainDb: Partial<Record<MixPart, number>> = {}
  const heard = (part: MixPart) => analysis[part]!.lufs + (part === 'drums' ? DRUM_OFFSET : 0)
  for (const part of present) {
    const want = targets[part] - targets[anchor]
    const has = heard(part) - heard(anchor)
    gainDb[part] = clamp(want - has, -15, 15)
  }
  // The loudest fader sits at full; everything else comes down from there (the master makes up the rest).
  const top = Math.max(...present.map((part) => gainDb[part]!))
  for (const part of present) levels[part] = Math.round(clamp(toGain(gainDb[part]! - top), 0.05, 1) * 100) / 100
  // Say what changed in the balance, against the anchor (the master gain makes up the overall level).
  const balance = (set: Record<MixPart, number>, part: MixPart) => toDb(set[part] || 0.05) - toDb(set[anchor] || 0.05)
  for (const part of present) {
    if (part === anchor) continue
    const change = balance(levels, part) - balance(current, part)
    if (Math.abs(change) >= 1.5) notes.push(`I turned the ${NAMES[part]} ${change > 0 ? 'up' : 'down'} ${Math.round(Math.abs(change))} dB against the ${NAMES[anchor]}`)
  }

  // 3. Rumble filters and clearing the low end out of the parts that don't need it.
  for (const part of present) eq[part] = { lowCut: part === 'drums' ? 25 : part === 'bass' ? 30 : 40 }
  for (const part of ['chords', 'lead'] as const) {
    if (!present.includes(part) || !present.includes('bass')) continue
    const bands = analysis[part]!.bands
    const lowShare = shareBelow(bands, 120)
    const cut = part === 'chords' ? 110 : 150
    // A part that really lives down low (a bass-register riff) only gets a gentle cut.
    eq[part]!.lowCut = shareBelow(bands, 250) > 0.6 ? 60 : cut
    if (lowShare > 0.05 && eq[part]!.lowCut > 60) notes.push(`I cleaned the low end out of the ${NAMES[part]} below ${hzLabel(eq[part]!.lowCut)} so it stops muddying the bass`)
  }

  // 2. Kick and bass sharing the same low band.
  if (present.includes('drums') && present.includes('bass')) {
    const drums = analysis.drums!.bands, bass = analysis.bass!.bands
    const kick = peakBand(drums, 40, 125)
    const bassPeak = peakBand(bass, 40, 250)
    if (kick >= 0 && bassPeak >= 0) {
      const level = (bands: number[], index: number, offset: number) => bands[index] + offset
      const kickHere = level(drums, kick, gainDb.drums ?? 0)
      const bassHere = level(bass, kick, gainDb.bass ?? 0)
      const bassTop = level(bass, bassPeak, gainDb.bass ?? 0)
      if (bassHere > bassTop - 9 && Math.abs(kickHere - bassHere) < 12) {
        const db = BASS_LED.has(genreId) ? -2 : -3
        eq.bass!.dip = { hz: Math.round(BANDS[kick]), db, q: 1.4 }
        notes.push(`The kick and bass were fighting around ${hzLabel(BANDS[kick])}, so I dipped the bass ${Math.abs(db)} dB right at the kick's note`)
      }
    }
  }

  // 4b. Melody and chords crowding the presence range.
  if (present.includes('lead') && present.includes('chords') && !eq.chords?.dip) {
    const lead = analysis.lead!.bands, chords = analysis.chords!.bands
    const presence = peakBand(lead, 1000, 5000)
    if (presence >= 0) {
      const leadHere = lead[presence] + (gainDb.lead ?? 0)
      const chordsHere = chords[presence] + (gainDb.chords ?? 0)
      if (chordsHere > leadHere - 6) {
        eq.chords!.dip = { hz: Math.round(BANDS[presence]), db: -2.5, q: 1.2 }
        notes.push(`The chords were covering the melody around ${hzLabel(BANDS[presence])}, so I carved a little space there`)
      }
    }
  }

  // 4a. Low-mid mud across the whole mix.
  const mix = BANDS.map((_, index) => 10 * Math.log10(present.reduce((sum, part) => sum + Math.pow(10, (analysis[part]!.bands[index] + (gainDb[part] ?? 0)) / 10), 0) || 1e-12))
  const muddy = peakBand(mix, 200, 500)
  if (muddy >= 0) {
    const around = [bandAt(100), bandAt(1000), bandAt(2000)].map((index) => mix[index])
    const excess = mix[muddy] - Math.max(...around)
    if (excess > 3) {
      const owner = present.filter((part) => part !== 'drums' && !eq[part]?.dip).sort((a, b) => (analysis[b]!.bands[muddy] + (gainDb[b] ?? 0)) - (analysis[a]!.bands[muddy] + (gainDb[a] ?? 0)))[0]
      if (owner) {
        eq[owner]!.dip = { hz: Math.round(BANDS[muddy]), db: -2, q: 1 }
        notes.push(`The low mids were piling up around ${hzLabel(BANDS[muddy])}, so I took 2 dB of mud out of the ${NAMES[owner]}`)
      }
    }
  }

  return { levels, eq, notes }
}

/** Master gain that brings a measured mix to release loudness, within ±12 dB. */
export function masterGainFor(mixLufs: number): number {
  if (mixLufs <= SILENT) return 0
  return round1(clamp(RELEASE_LUFS - mixLufs, -12, 12))
}

/** A short plain summary Fret can say. */
export function mixSummary(mix: SongMix): string {
  const lines = mix.notes.length ? mix.notes : ['The balance was already close, so I only added clean-up filters']
  return `🎚️ Mixed it. ${lines.join('. ')}. I also set the master so it plays at about ${RELEASE_LUFS} LUFS, the loudness Spotify and YouTube use. Say "undo" to hear the old mix.`
}
