import type { VocalTonePreset } from '../audio/VocalChain'

export interface VocalFxRecipe {
  id: string
  label: string
  description: string
  /** High-pass cutoff in Hz (0 disables). */
  highpassHz: number
  /** Cut/boost in dB around 320 Hz to tame boxy room mud. */
  mudCutDb: number
  /** Presence boost/cut in dB around 3.2 kHz. */
  presenceGainDb: number
  /** Cut in dB around 7.2 kHz to tame harsh sibilance (S/T sounds). */
  deEssCutDb: number
  /** Dynamics compressor threshold in dBFS. */
  compressorThresholdDb: number
  /** Dynamics compressor ratio (1 = bypass). */
  compressorRatio: number
  /** Subtle harmonic warmth/grit 0..0.45 (WaveShaper). */
  saturationAmount: number
  /** Slapback echo time in ms (0 disables). */
  slapDelayMs: number
  /** Slapback wet mix 0..0.3. */
  slapDelayWet: number
  /** Damped room ambience wet mix 0..0.35. */
  roomWetGain: number
}

export const STYLE_VOCAL_FX_PRESETS: ReadonlyArray<VocalFxRecipe> = [
  {
    id: 'raw',
    label: 'Raw / Dry',
    description: 'Unprocessed original microphone capture',
    highpassHz: 0,
    mudCutDb: 0,
    presenceGainDb: 0,
    deEssCutDb: 0,
    compressorThresholdDb: 0,
    compressorRatio: 1,
    saturationAmount: 0,
    slapDelayMs: 0,
    slapDelayWet: 0,
    roomWetGain: 0,
  },
  {
    id: 'clean',
    label: 'Studio Clean',
    description: '80 Hz rumble cut, +2.5 dB vocal presence, and gentle 3:1 leveling',
    highpassHz: 80,
    mudCutDb: -1.0,
    presenceGainDb: 2.5,
    deEssCutDb: -1.0,
    compressorThresholdDb: -18,
    compressorRatio: 3,
    saturationAmount: 0,
    slapDelayMs: 0,
    slapDelayWet: 0,
    roomWetGain: 0,
  },
  {
    id: 'room',
    label: 'Live Room',
    description: 'Studio Clean plus subtle damped room ambience so vocals sit in the mix',
    highpassHz: 80,
    mudCutDb: -1.0,
    presenceGainDb: 2.5,
    deEssCutDb: -1.0,
    compressorThresholdDb: -18,
    compressorRatio: 3,
    saturationAmount: 0,
    slapDelayMs: 0,
    slapDelayWet: 0,
    roomWetGain: 0.16,
  },
  {
    id: 'de-mud-presence',
    label: 'De-Mud & Clarity',
    description: '100 Hz HPF, -3.5 dB boxy room cut at 320 Hz, and +3.5 dB air/presence lift',
    highpassHz: 100,
    mudCutDb: -3.5,
    presenceGainDb: 3.5,
    deEssCutDb: -1.0,
    compressorThresholdDb: -20,
    compressorRatio: 3.2,
    saturationAmount: 0,
    slapDelayMs: 0,
    slapDelayWet: 0,
    roomWetGain: 0.08,
  },
  {
    id: 'de-ess-smooth',
    label: 'De-Ess & Smooth',
    description: 'Tames sharp 7 kHz sibilance and smooths dynamic peaks for intimate delivery',
    highpassHz: 85,
    mudCutDb: -1.0,
    presenceGainDb: 1.0,
    deEssCutDb: -4.0,
    compressorThresholdDb: -22,
    compressorRatio: 4.0,
    saturationAmount: 0,
    slapDelayMs: 0,
    slapDelayWet: 0,
    roomWetGain: 0.12,
  },
  {
    id: 'post-punk-slap',
    label: 'Post-Punk Slapback',
    description: 'Dark-cut clarity, 115 ms tape slapback echo, and moody hall ambience',
    highpassHz: 95,
    mudCutDb: -2.0,
    presenceGainDb: 2.8,
    deEssCutDb: -1.5,
    compressorThresholdDb: -19,
    compressorRatio: 3.5,
    saturationAmount: 0.14,
    slapDelayMs: 115,
    slapDelayWet: 0.18,
    roomWetGain: 0.22,
  },
  {
    id: 'grit-punch',
    label: 'Grit & Punch',
    description: 'Tight 4.5:1 compression, subtle harmonic drive, and upper-mid cut for heavy guitars',
    highpassHz: 110,
    mudCutDb: -2.5,
    presenceGainDb: 3.2,
    deEssCutDb: -2.0,
    compressorThresholdDb: -22,
    compressorRatio: 4.5,
    saturationAmount: 0.3,
    slapDelayMs: 75,
    slapDelayWet: 0.08,
    roomWetGain: 0.06,
  },
  {
    id: 'dreamy-wash',
    label: 'Dreamy Ambience',
    description: 'Silky compression, gentle presence, 160 ms echo, and spacious damped tail',
    highpassHz: 90,
    mudCutDb: -1.5,
    presenceGainDb: 1.5,
    deEssCutDb: -2.0,
    compressorThresholdDb: -20,
    compressorRatio: 3.0,
    saturationAmount: 0,
    slapDelayMs: 160,
    slapDelayWet: 0.16,
    roomWetGain: 0.3,
  },
]

export function findVocalFxPreset(id: VocalTonePreset | string): VocalFxRecipe {
  return STYLE_VOCAL_FX_PRESETS.find((item) => item.id === id) ?? STYLE_VOCAL_FX_PRESETS[1]
}

/**
 * The same sound on a Studio vocal track: maps a recipe onto the Studio's chain fields
 * (mud cut on the mid band at 320 Hz, presence on the high shelf, slapback and room).
 */
export function recipeToStudioChain(recipe: VocalFxRecipe): Partial<import('../studio/presets').VocalChain> {
  return {
    lowCut: recipe.highpassHz || 20,
    mid: recipe.mudCutDb,
    midFreq: 320,
    high: recipe.presenceGainDb,
    compThreshold: recipe.compressorThresholdDb,
    compRatio: recipe.compressorRatio,
    deess: Math.min(1, Math.max(0, -recipe.deEssCutDb / 5)),
    drive: recipe.saturationAmount,
    driveMix: recipe.saturationAmount > 0 ? 0.35 : 0,
    ...(recipe.slapDelayMs > 0 ? { delayTime: 'slap' as const, delayMix: recipe.slapDelayWet, delayFeedback: 0.12 } : { delayMix: 0 }),
    reverbMix: recipe.roomWetGain,
    reverbDecay: recipe.roomWetGain > 0 ? 1.6 : 1.2,
  }
}
