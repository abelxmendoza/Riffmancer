import { inScale, NOTE_NAMES, noteName, SCALE_LABELS, type ScaleName } from '../beatmaker/theory'
import { detectFundamental } from '../beatmaker/tuner'
import { fft } from '../mix/measure'
import { findVocalFxPreset, type VocalFxRecipe } from './vocalFx'

export type VocalToneProfile = 'Dark / Warm' | 'Boxy / Muddy' | 'Balanced' | 'Bright / Sibilant'
export type VocalDeliveryProfile = 'Breathy / Soft' | 'Balanced / Controlled' | 'Dynamic / Expressive' | 'Belted / Loud'

export interface VocalPitchSummary {
  voicedFrames: number
  medianHz: number | null
  lowNote: string | null
  highNote: string | null
  registerLabel: string
  meanCentsOffset: number
  stabilityCents: number
  inKeyPercent: number | null
  driftMoments: Array<{ timeSeconds: number; note: string; cents: number }>
}

export interface VocalToneSummary {
  profile: VocalToneProfile
  rumbleRatio: number
  mudRatio: number
  presenceRatio: number
  sibilanceRatio: number
}

export interface VocalDeliverySummary {
  profile: VocalDeliveryProfile
  averageDb: number
  peakDb: number
  dynamicRangeDb: number
  clippingRisk: boolean
  tooQuiet: boolean
}

export interface VocalPhrasingSummary {
  durationSeconds: number
  voicedPercent: number
  phraseCount: number
  averagePhraseSeconds: number
  longestPhraseSeconds: number
}

export interface VocalTakeReport {
  analyzedAt: string
  pitch: VocalPitchSummary
  tone: VocalToneSummary
  delivery: VocalDeliverySummary
  phrasing: VocalPhrasingSummary
  coachingTips: string[]
  recommendedFx: VocalFxRecipe[]
}

export interface AnalyzeVocalOptions {
  songKey?: { root: number; scale: ScaleName }
  genreId?: string
}

const MIN_VOCAL_HZ = 75
const MAX_VOCAL_HZ = 1150

/** Hann-windowed magnitude spectrum of one frame, using the mix engine's FFT. */
function fftRealMagnitude(frame: Float32Array): Float32Array {
  const n = frame.length
  const re = new Float64Array(n)
  const im = new Float64Array(n)
  for (let i = 0; i < n; i += 1) re[i] = frame[i] * 0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1)))
  fft(re, im)
  const mag = new Float32Array(n >> 1)
  for (let k = 0; k < mag.length; k += 1) mag[k] = Math.hypot(re[k], im[k])
  return mag
}

function toDb(linear: number): number {
  return 20 * Math.log10(Math.max(1e-6, linear))
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)))
  return sorted[idx]
}

function classifyRegister(medianHz: number | null): string {
  if (!medianHz) return 'Unpitched / spoken'
  if (medianHz < 165) return 'Bass / Baritone'
  if (medianHz < 275) return 'Tenor / Low Alto'
  if (medianHz < 420) return 'Alto / Mezzo'
  return 'Soprano / High'
}

/**
 * Real local DSP analysis of a recorded vocal take:
 * measures pitch drift & key accuracy, spectral tone (rumble/mud/presence/sibilance),
 * dynamic delivery, phrase durations, and synthesizes a custom non-destructive FX chain + coaching tips.
 */
export function analyzeVocalTake(
  samples: Float32Array,
  sampleRate: number,
  options: AnalyzeVocalOptions = {},
): VocalTakeReport {
  const durationSeconds = sampleRate > 0 ? samples.length / sampleRate : 0
  const fftSize = 2048
  const hopSize = 1024
  const pitchWin = Math.min(4096, Math.max(2048, samples.length))

  let peak = 0
  for (let i = 0; i < samples.length; i += 1) {
    const abs = Math.abs(samples[i])
    if (abs > peak) peak = abs
  }
  const peakDb = round1(toDb(peak))

  // Frame-wise RMS, spectral bands, and vocal phrasing
  const frameRmsList: number[] = []
  const activeMask: boolean[] = []
  let rumbleEnergy = 0
  let mudEnergy = 0
  let presenceEnergy = 0
  let sibilanceEnergy = 0
  let totalSpectralEnergy = 0

  const hzPerBin = sampleRate / fftSize
  const totalFrames = Math.max(0, Math.floor((samples.length - fftSize) / hopSize) + 1)

  for (let f = 0; f < totalFrames; f += 1) {
    const start = f * hopSize
    const slice = samples.subarray(start, start + fftSize)
    let sumSq = 0
    for (let i = 0; i < slice.length; i += 1) sumSq += slice[i] * slice[i]
    const rms = Math.sqrt(sumSq / slice.length)
    frameRmsList.push(rms)

    const isActive = rms > 0.015
    activeMask.push(isActive)
    if (!isActive) continue

    const mag = fftRealMagnitude(slice)
    for (let k = 1; k < mag.length; k += 1) {
      const freq = k * hzPerBin
      if (freq > 10000) break
      const power = mag[k] * mag[k]
      totalSpectralEnergy += power
      if (freq < 100) rumbleEnergy += power
      else if (freq >= 200 && freq <= 450) mudEnergy += power
      else if (freq >= 2500 && freq <= 5000) presenceEnergy += power
      else if (freq >= 6000 && freq <= 9500) sibilanceEnergy += power
    }
  }

  // Delivery & dynamics
  const activeRmsDb = frameRmsList
    .filter((rms) => rms > 0.015)
    .map((rms) => toDb(rms))
    .sort((a, b) => a - b)

  const averageDb = activeRmsDb.length > 0
    ? round1(activeRmsDb.reduce((sum, v) => sum + v, 0) / activeRmsDb.length)
    : -60
  const dynamicRangeDb = activeRmsDb.length >= 3
    ? round1(Math.max(0, percentile(activeRmsDb, 0.95) - percentile(activeRmsDb, 0.2)))
    : 0

  const clippingRisk = peakDb >= -0.8
  const tooQuiet = activeRmsDb.length === 0 || averageDb < -30

  let deliveryProfile: VocalDeliveryProfile = 'Balanced / Controlled'
  if (tooQuiet || averageDb < -24) deliveryProfile = 'Breathy / Soft'
  else if (averageDb > -11 || clippingRisk) deliveryProfile = 'Belted / Loud'
  else if (dynamicRangeDb >= 11) deliveryProfile = 'Dynamic / Expressive'

  // Phrasing & durations
  const hopSec = sampleRate > 0 ? hopSize / sampleRate : 0
  const minGapFrames = Math.max(1, Math.round(0.32 / Math.max(0.001, hopSec)))
  const phrases: number[] = []
  let inPhrase = false
  let phraseFrames = 0
  let silenceRun = 0

  for (const active of activeMask) {
    if (active) {
      inPhrase = true
      phraseFrames += 1 + silenceRun
      silenceRun = 0
    } else if (inPhrase) {
      silenceRun += 1
      if (silenceRun >= minGapFrames) {
        const dur = (phraseFrames - silenceRun) * hopSec
        if (dur >= 0.18) phrases.push(dur)
        inPhrase = false
        phraseFrames = 0
        silenceRun = 0
      }
    }
  }
  if (inPhrase) {
    const dur = phraseFrames * hopSec
    if (dur >= 0.18) phrases.push(dur)
  }

  const voicedPercent = activeMask.length > 0
    ? Math.round((activeMask.filter(Boolean).length / activeMask.length) * 100)
    : 0
  const averagePhraseSeconds = phrases.length > 0
    ? round2(phrases.reduce((sum, v) => sum + v, 0) / phrases.length)
    : 0
  const longestPhraseSeconds = phrases.length > 0 ? round2(Math.max(...phrases)) : 0

  // Pitch tracking across vocal frames
  const pitchHop = Math.max(2048, Math.round(sampleRate * 0.08))
  const freqs: number[] = []
  const midis: number[] = []
  const centsList: number[] = []
  let inKeyCount = 0
  const driftMoments: Array<{ timeSeconds: number; note: string; cents: number }> = []

  if (samples.length >= pitchWin && sampleRate > 0) {
    for (let offset = 0; offset + pitchWin <= samples.length; offset += pitchHop) {
      const detected = detectFundamental(samples.subarray(offset, offset + pitchWin), sampleRate)
      if (!detected) continue
      if (detected.frequency < MIN_VOCAL_HZ || detected.frequency > MAX_VOCAL_HZ) continue
      freqs.push(detected.frequency)
      midis.push(detected.midi)
      centsList.push(detected.cents)
      if (options.songKey && inScale(detected.midi, options.songKey.root, options.songKey.scale)) {
        inKeyCount += 1
      }
      if (Math.abs(detected.cents) >= 22 && driftMoments.length < 4) {
        const timeSeconds = round1(offset / sampleRate)
        const last = driftMoments.at(-1)
        if (!last || timeSeconds - last.timeSeconds >= 1.2) {
          driftMoments.push({ timeSeconds, note: detected.note, cents: Math.round(detected.cents) })
        }
      }
    }
  }

  const sortedFreqs = [...freqs].sort((a, b) => a - b)
  const medianHz = sortedFreqs.length > 0 ? round1(percentile(sortedFreqs, 0.5)) : null
  const lowNote = midis.length > 0 ? noteName(Math.min(...midis)) : null
  const highNote = midis.length > 0 ? noteName(Math.max(...midis)) : null
  const meanCentsOffset = centsList.length > 0
    ? round1(centsList.reduce((sum, c) => sum + c, 0) / centsList.length)
    : 0
  const stabilityCents = centsList.length >= 2
    ? round1(Math.sqrt(centsList.reduce((sum, c) => sum + (c - meanCentsOffset) ** 2, 0) / centsList.length))
    : 0
  const inKeyPercent = options.songKey && midis.length > 0
    ? Math.round((inKeyCount / midis.length) * 100)
    : null

  // Spectral ratios
  const denom = Math.max(1e-12, totalSpectralEnergy)
  const rumbleRatio = round3(rumbleEnergy / denom)
  const mudRatio = round3(mudEnergy / denom)
  const presenceRatio = round3(presenceEnergy / denom)
  const sibilanceRatio = round3(sibilanceEnergy / denom)

  let toneProfile: VocalToneProfile = 'Balanced'
  if (sibilanceRatio >= 0.16) toneProfile = 'Bright / Sibilant'
  else if (mudRatio >= 0.34) toneProfile = 'Boxy / Muddy'
  else if (presenceRatio < 0.08 && mudRatio >= 0.2) toneProfile = 'Dark / Warm'

  // Build tailored custom FX recipe from actual measured audio characteristics
  const tailoredHighpass = rumbleRatio >= 0.06 ? 110 : 85
  const tailoredMudCut = mudRatio >= 0.34 ? -3.5 : mudRatio >= 0.22 ? -2.0 : -0.5
  const tailoredPresence = sibilanceRatio >= 0.16 ? 0.5 : presenceRatio < 0.1 ? 3.5 : 2.0
  const tailoredDeEss = sibilanceRatio >= 0.16 ? -4.0 : sibilanceRatio >= 0.09 ? -2.0 : 0
  const tailoredRatio = dynamicRangeDb >= 11 || clippingRisk ? 4.2 : 2.8
  const tailoredThresh = tooQuiet ? -26 : clippingRisk ? -22 : -18
  const heavyGenre = options.genreId === 'metal' || options.genreId === 'punk'
  const postPunkGenre = options.genreId === 'post-punk'

  const tailoredRecipe: VocalFxRecipe = {
    id: 'tailored',
    label: 'Made for this take',
    description: buildTailoredDescription(tailoredHighpass, tailoredMudCut, tailoredPresence, tailoredDeEss, tailoredRatio),
    highpassHz: tailoredHighpass,
    mudCutDb: tailoredMudCut,
    presenceGainDb: tailoredPresence,
    deEssCutDb: tailoredDeEss,
    compressorThresholdDb: tailoredThresh,
    compressorRatio: tailoredRatio,
    saturationAmount: heavyGenre ? 0.22 : 0,
    slapDelayMs: postPunkGenre ? 110 : 0,
    slapDelayWet: postPunkGenre ? 0.14 : 0,
    roomWetGain: heavyGenre ? 0.08 : 0.14,
  }

  // Pick 2 complementary style presets
  const stylePicks: VocalFxRecipe[] = [tailoredRecipe]
  if (toneProfile === 'Boxy / Muddy') stylePicks.push(findVocalFxPreset('de-mud-presence'))
  else if (toneProfile === 'Bright / Sibilant') stylePicks.push(findVocalFxPreset('de-ess-smooth'))
  else stylePicks.push(findVocalFxPreset('clean'))

  if (heavyGenre) stylePicks.push(findVocalFxPreset('grit-punch'))
  else if (postPunkGenre || toneProfile === 'Dark / Warm') stylePicks.push(findVocalFxPreset('post-punk-slap'))
  else stylePicks.push(findVocalFxPreset('dreamy-wash'))

  // Coaching tips grounded in what was measured, in plain words (no dB or cents).
  const coachingTips: string[] = []
  const range = lowNote && highNote ? (lowNote === highNote ? `around ${lowNote}` : `from ${lowNote} to ${highNote}`) : ''

  if (clippingRisk) {
    coachingTips.push('Too loud: it distorted (clipping) on the loudest bits. Step back a hand\'s width from the mic or turn the input down a little.')
  } else if (tooQuiet) {
    coachingTips.push('Too quiet. Get closer to the mic or turn the input up, so your voice and pitch come through clearly.')
  } else if (dynamicRangeDb >= 11) {
    coachingTips.push('Your soft lines and loud lines are far apart. The suggested sound evens them out so quiet words don\'t get lost.')
  }

  if (freqs.length > 0) {
    if (Math.abs(meanCentsOffset) >= 12) {
      coachingTips.push(meanCentsOffset < 0
        ? `You sat a little flat overall (${range}). Give the ends of long notes more breath, or try the song a half step lower.`
        : `You sat a little sharp overall (${range}). Relax your throat on the high entries.`)
    } else {
      coachingTips.push(`Your pitch was steady (${range}, ${registerLabelForTip(medianHz)} range).`)
    }
    if (inKeyPercent !== null && options.songKey) {
      const keyName = `${NOTE_NAMES[options.songKey.root]} ${SCALE_LABELS[options.songKey.scale].split(' ')[0].toLowerCase()}`
      coachingTips.push(inKeyPercent < 75
        ? `About ${inKeyPercent}% of your notes were in the song's key (${keyName}). Loop the tricky line slower and try again.`
        : `${inKeyPercent}% of your notes were in the song's key (${keyName}). Nice.`)
    }
  } else {
    coachingTips.push('I couldn\'t hear clear notes. Sing held vowels a little closer to the mic and try again.')
  }

  if (toneProfile === 'Boxy / Muddy') {
    coachingTips.push('It sounds a bit boxy, like a small room. The suggested sound clears that up.')
  } else if (toneProfile === 'Bright / Sibilant') {
    coachingTips.push('Your S sounds are sharp. Turn the mic slightly to the side; the suggested sound softens them too.')
  } else if (rumbleRatio >= 0.06) {
    coachingTips.push('There\'s low thumping from the mic stand or breath. The suggested sound cuts it.')
  }

  if (phrases.length > 0 && longestPhraseSeconds >= 4.5) {
    coachingTips.push(`Your longest line ran ${Math.round(longestPhraseSeconds)} seconds without a break. Plan a quick breath right before it.`)
  }

  return {
    analyzedAt: new Date().toISOString(),
    pitch: {
      voicedFrames: freqs.length,
      medianHz,
      lowNote,
      highNote,
      registerLabel: classifyRegister(medianHz),
      meanCentsOffset,
      stabilityCents,
      inKeyPercent,
      driftMoments,
    },
    tone: {
      profile: toneProfile,
      rumbleRatio,
      mudRatio,
      presenceRatio,
      sibilanceRatio,
    },
    delivery: {
      profile: deliveryProfile,
      averageDb,
      peakDb,
      dynamicRangeDb,
      clippingRisk,
      tooQuiet,
    },
    phrasing: {
      durationSeconds: round2(durationSeconds),
      voicedPercent,
      phraseCount: phrases.length,
      averagePhraseSeconds,
      longestPhraseSeconds,
    },
    coachingTips: coachingTips.slice(0, 4),
    recommendedFx: stylePicks,
  }
}

function registerLabelForTip(medianHz: number | null): string {
  return classifyRegister(medianHz).toLowerCase()
}

function buildTailoredDescription(
  hpf: number,
  mudCut: number,
  presence: number,
  deEss: number,
  ratio: number,
): string {
  const parts = [hpf >= 100 ? 'cuts low thumps' : 'cuts rumble']
  if (mudCut <= -1.5) parts.push('less boxy')
  if (presence >= 1.5) parts.push('clearer words')
  if (deEss <= -1.5) parts.push('softer S sounds')
  parts.push(ratio >= 4 ? 'evens out loud and soft lines' : 'steadier level')
  const text = parts.join(', ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function round1(value: number): number {
  return Math.round(value * 10) / 10
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000
}
