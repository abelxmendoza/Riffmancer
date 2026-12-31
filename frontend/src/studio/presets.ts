import type { DriveType } from '../audio/drive'
/**
 * Vocal and master chain presets for the Studio. Pure data: the audio engine turns a chain into
 * Tone.js effects, and the tests check every preset stays in range.
 *
 * Settings are starting points from common mixing practice for each style, not rules. Every slider
 * stays editable after a preset is loaded.
 */

export type DelayTime = 'slap' | '16n' | '8n' | '8n.' | '4n' | '4n.' | '2n'

export interface VocalChain {
  /** Noise gate. Threshold in dB; off when `gate` is false. */
  gate: boolean
  gateThreshold: number
  /** High-pass filter in Hz: removes rumble and mic thumps. */
  lowCut: number
  /** Low-pass filter in Hz: 20000 is open, low values give a lo-fi or telephone sound. */
  highCut: number
  /** Three-band EQ in dB. */
  low: number
  mid: number
  high: number
  /** Center of the mid band in Hz. */
  midFreq: number
  /** Compressor. */
  compThreshold: number
  compRatio: number
  compAttack: number
  compRelease: number
  /** De-esser strength, 0–1: compresses only the harsh "s" range. */
  deess: number
  /** Saturation / distortion amount and how much of it is blended in, 0–1. */
  drive: number
  driveMix: number
  /** Distortion flavour (default: distortion). */
  driveType?: DriveType
  /** Octave-down layer for screams and gutturals, 0–1. */
  octaveDown: number
  /** Parallel octave-up layer, 0–1. Optional for older projects. */
  octaveUp?: number
  /** Automatic double-tracking, 0–1. */
  doubler: number
  /** Chorus, 0–1. */
  chorus: number
  /** Delay synced to the project tempo. */
  delayTime: DelayTime
  delayFeedback: number
  delayMix: number
  pingPong: boolean
  /** Reverb. Decay and pre-delay in seconds. */
  reverbDecay: number
  reverbPreDelay: number
  reverbMix: number
  /** Output trim in dB. */
  output: number
  /** Matching EQ, in dB per band (MATCH_BANDS), set by "match the original singer". Missing: flat. */
  match?: number[]
}

export interface VocalPreset {
  id: string
  name: string
  /** Genre id shared with the Beat Maker genres, or 'utility' for genre-free tools. */
  genre: string
  /** What part of the vocal this preset is for. */
  role: 'lead' | 'double' | 'ad-lib' | 'scream' | 'gang' | 'harmony' | 'fx'
  description: string
  tip: string
  chain: VocalChain
}

export interface MasterChain {
  /** Bus "glue" compressor. */
  glueThreshold: number
  glueRatio: number
  /** Tilt EQ in dB. */
  low: number
  high: number
  /** Limiter ceiling in dBFS. */
  ceiling: number
  /** Gain into the limiter in dB: the "loudness" knob. */
  drive: number
}

export interface MasterPreset {
  id: string
  name: string
  genre: string
  description: string
  chain: MasterChain
}

export const NATURAL: VocalChain = {
  gate: false,
  gateThreshold: -50,
  lowCut: 90,
  highCut: 20000,
  low: 0,
  mid: 0,
  high: 1.5,
  midFreq: 1500,
  compThreshold: -18,
  compRatio: 3,
  compAttack: 0.01,
  compRelease: 0.15,
  deess: 0.3,
  drive: 0,
  driveMix: 0,
  octaveDown: 0,
  octaveUp: 0,
  doubler: 0,
  chorus: 0,
  delayTime: '8n',
  delayFeedback: 0.2,
  delayMix: 0,
  pingPong: false,
  reverbDecay: 1.6,
  reverbPreDelay: 0.02,
  reverbMix: 0.12,
  output: 0,
}

const chain = (changes: Partial<VocalChain>): VocalChain => ({ ...NATURAL, ...changes })

export const VOCAL_PRESETS: VocalPreset[] = [
  // Post punk
  {
    id: 'post-punk-baritone', name: 'Cold Baritone', genre: 'post-punk', role: 'lead',
    description: 'Deep, detached lead in a big dark room with a slapback echo.',
    tip: 'Sing a little lower and flatter than feels natural. The room does the drama.',
    chain: chain({ lowCut: 80, low: 1.5, mid: -2, midFreq: 600, high: 2, compThreshold: -20, compRatio: 4, drive: 0.15, driveMix: 0.25, chorus: 0.15, delayTime: 'slap', delayFeedback: 0.15, delayMix: 0.22, reverbDecay: 3.8, reverbPreDelay: 0.04, reverbMix: 0.32 }),
  },
  {
    id: 'post-punk-shout', name: 'Shouted Chant', genre: 'post-punk', role: 'lead',
    description: 'Mid-forward, slightly crunchy shout with a dotted-eighth echo.',
    tip: 'Back off the mic a few inches when you shout so the compressor isn\'t slammed.',
    chain: chain({ lowCut: 140, highCut: 12000, mid: 3, midFreq: 1800, compThreshold: -24, compRatio: 6, drive: 0.35, driveMix: 0.4, delayTime: '8n.', delayFeedback: 0.3, delayMix: 0.18, reverbDecay: 2.2, reverbMix: 0.2 }),
  },
  {
    id: 'post-punk-ghost', name: 'Ghost Double', genre: 'post-punk', role: 'double',
    description: 'Washed-out, chorused double that sits behind the lead.',
    tip: 'Pan it opposite a second double and keep it 6 dB under the lead.',
    chain: chain({ lowCut: 200, highCut: 9000, chorus: 0.5, doubler: 0.4, reverbDecay: 4.5, reverbMix: 0.45, output: -4 }),
  },
  // Metal
  {
    id: 'metal-clean', name: 'Clean Lead', genre: 'metal', role: 'lead',
    description: 'Big, polished clean vocal: tight compression, wide double, long hall.',
    tip: 'Record two takes of the chorus and put the second on a "Double" track.',
    chain: chain({ lowCut: 100, mid: -1.5, midFreq: 400, high: 3, compThreshold: -22, compRatio: 5, compAttack: 0.005, deess: 0.45, drive: 0.08, driveMix: 0.2, doubler: 0.3, delayTime: '4n', delayFeedback: 0.25, delayMix: 0.12, reverbDecay: 2.8, reverbMix: 0.22 }),
  },
  {
    id: 'metal-scream', name: 'Scream / Fry', genre: 'metal', role: 'scream',
    description: 'Aggressive, saturated scream with an octave-down layer for weight.',
    tip: 'Screams need air, not volume: stay close to the mic and let the gain do the work.',
    chain: chain({ gate: true, gateThreshold: -42, lowCut: 120, low: 2, mid: 4, midFreq: 2200, high: -1, compThreshold: -28, compRatio: 8, compAttack: 0.003, compRelease: 0.08, deess: 0.2, drive: 0.55, driveMix: 0.6, octaveDown: 0.3, doubler: 0.25, delayMix: 0.06, reverbDecay: 1.4, reverbMix: 0.12 }),
  },
  {
    id: 'metal-guttural', name: 'Guttural Low', genre: 'metal', role: 'scream',
    description: 'Deathcore-style low growl: heavy octave layer, dark and dry.',
    tip: 'Keep it short and punchy; long held lows turn to mud in a dense mix.',
    chain: chain({ gate: true, gateThreshold: -40, lowCut: 70, highCut: 9000, low: 4, mid: -2, midFreq: 900, compThreshold: -30, compRatio: 10, compAttack: 0.002, drive: 0.6, driveMix: 0.5, octaveDown: 0.55, reverbDecay: 1, reverbMix: 0.08 }),
  },
  // Metal kinds (one signature preset each; plain metal keeps clean/scream/guttural above)
  {
    id: 'thrash-shout', name: 'Thrash Shout', genre: 'metal-thrash', role: 'scream',
    description: 'Barked, mid-forward shout with a short slap echo.',
    tip: 'Shout from the diaphragm, short phrases, mic a fist away.',
    chain: chain({ gate: true, gateThreshold: -42, lowCut: 140, mid: 4, midFreq: 2000, compThreshold: -26, compRatio: 7, drive: 0.4, driveMix: 0.45, delayTime: 'slap', delayMix: 0.14, reverbDecay: 1.1, reverbMix: 0.1 }),
  },
  {
    id: 'death-guttural', name: 'Death Guttural', genre: 'metal-death', role: 'scream',
    description: 'Lowest growl: heavy octave layer, dark and dry.',
    tip: 'Short bursts. Long lows turn to mud under blast beats.',
    chain: chain({ gate: true, gateThreshold: -40, lowCut: 65, highCut: 8500, low: 4, mid: -2, midFreq: 850, compThreshold: -30, compRatio: 10, drive: 0.65, driveMix: 0.55, octaveDown: 0.6, reverbDecay: 0.9, reverbMix: 0.07 }),
  },
  {
    id: 'black-shriek', name: 'Black Shriek', genre: 'metal-black', role: 'scream',
    description: 'Thin, cold shriek buried in frosty reverb.',
    tip: 'Higher and thinner than feels natural; the reverb is the sound.',
    chain: chain({ lowCut: 300, highCut: 11000, mid: 3, midFreq: 2800, high: 2, compThreshold: -26, compRatio: 6, drive: 0.35, driveMix: 0.35, delayTime: '8n.', delayFeedback: 0.35, delayMix: 0.2, reverbDecay: 4.8, reverbMix: 0.5 }),
  },
  {
    id: 'doom-chant', name: 'Doom Chant', genre: 'metal-doom', role: 'lead',
    description: 'Slow, huge clean chant in a cavern.',
    tip: 'Sing long notes and let the room carry them. Do not rush.',
    chain: chain({ lowCut: 80, low: 2, mid: -1, midFreq: 500, high: 1, compThreshold: -20, compRatio: 4, drive: 0.15, driveMix: 0.25, delayTime: '4n.', delayFeedback: 0.3, delayMix: 0.18, reverbDecay: 5, reverbMix: 0.42 }),
  },
  {
    id: 'metalcore-clean', name: 'Metalcore Clean', genre: 'metal-metalcore', role: 'lead',
    description: 'Polished clean chorus vocal, wide and bright.',
    tip: 'Double the chorus and pan the takes apart.',
    chain: chain({ lowCut: 100, mid: -1.5, midFreq: 400, high: 3.5, compThreshold: -22, compRatio: 5, deess: 0.5, doubler: 0.35, delayTime: '4n', delayFeedback: 0.25, delayMix: 0.12, reverbDecay: 2.6, reverbMix: 0.22 }),
  },
  {
    id: 'djent-bark', name: 'Djent Bark', genre: 'metal-djent', role: 'scream',
    description: 'Dry, gated, percussive bark locked to the chugs.',
    tip: 'Rhythmic and short. Silence between lines is part of it.',
    chain: chain({ gate: true, gateThreshold: -38, lowCut: 130, mid: 4, midFreq: 1800, compThreshold: -28, compRatio: 8, compRelease: 0.06, drive: 0.45, driveMix: 0.45, octaveDown: 0.2, reverbDecay: 0.8, reverbMix: 0.06 }),
  },
  {
    id: 'nu-rap-scream', name: 'Nu Rap-Scream', genre: 'metal-nu', role: 'lead',
    description: 'Bounce rap that flips into a scream, slap echo on top.',
    tip: 'Ride the groove, then push the last word of each line.',
    chain: chain({ lowCut: 110, mid: 3, midFreq: 1600, high: 2, compThreshold: -24, compRatio: 6, drive: 0.3, driveMix: 0.35, delayTime: 'slap', delayMix: 0.16, reverbDecay: 1.3, reverbMix: 0.12 }),
  },
  {
    id: 'groove-roar', name: 'Groove Roar', genre: 'metal-groove', role: 'scream',
    description: 'Mid-tempo roar with weight and a short room.',
    tip: 'Plant your feet. Roar on the downbeat with the kick.',
    chain: chain({ gate: true, gateThreshold: -42, lowCut: 110, low: 2, mid: 3.5, midFreq: 1900, compThreshold: -27, compRatio: 7, drive: 0.5, driveMix: 0.5, octaveDown: 0.25, reverbDecay: 1.2, reverbMix: 0.1 }),
  },
  {
    id: 'heavy-arena', name: 'Arena Lead', genre: 'metal-heavy', role: 'lead',
    description: 'Classic arena clean: bright, wide, long hall.',
    tip: 'Sing out like the back row paid for it.',
    chain: chain({ lowCut: 95, mid: -1, midFreq: 450, high: 3, compThreshold: -21, compRatio: 4.5, deess: 0.4, doubler: 0.3, chorus: 0.15, delayTime: '4n', delayFeedback: 0.28, delayMix: 0.14, reverbDecay: 3.2, reverbMix: 0.26 }),
  },
  {
    id: 'power-soar', name: 'Power Soar', genre: 'metal-power', role: 'lead',
    description: 'Soaring high clean with heroic delay trails.',
    tip: 'Warm up first. The high notes are the whole job.',
    chain: chain({ lowCut: 100, high: 3.5, compThreshold: -22, compRatio: 5, deess: 0.5, doubler: 0.25, delayTime: '8n.', delayFeedback: 0.35, delayMix: 0.18, reverbDecay: 3.6, reverbMix: 0.3 }),
  },
  {
    id: 'melodeath-roar', name: 'Melodeath Roar', genre: 'metal-melodeath', role: 'scream',
    description: 'Mid-range harsh roar that sits under the guitar melodies.',
    tip: 'Keep it mid-range and rhythmic; the guitars carry the tune.',
    chain: chain({ gate: true, gateThreshold: -42, lowCut: 120, mid: 3, midFreq: 1700, compThreshold: -28, compRatio: 7, drive: 0.55, driveMix: 0.5, doubler: 0.3, reverbDecay: 1.8, reverbMix: 0.14 }),
  },
  {
    id: 'deathcore-low', name: 'Deathcore Lows', genre: 'metal-deathcore', role: 'scream',
    description: 'Very low, compressed gutturals with a sub layer for breakdowns.',
    tip: 'Save the lowest notes for the breakdown hits.',
    chain: chain({ gate: true, gateThreshold: -40, lowCut: 70, low: 4, mid: 1.5, midFreq: 1200, compThreshold: -30, compRatio: 9, drive: 0.6, driveMix: 0.55, octaveDown: 0.45, reverbDecay: 1.1, reverbMix: 0.08 }),
  },
  {
    id: 'grind-bark', name: 'Grind Bark', genre: 'metal-grind', role: 'scream',
    description: 'Short, distorted barks and squeals, nearly dry.',
    tip: 'Short bursts. Breathe between them.',
    chain: chain({ gate: true, gateThreshold: -38, lowCut: 130, mid: 4, midFreq: 2200, compThreshold: -30, compRatio: 10, drive: 0.75, driveMix: 0.7, reverbDecay: 0.8, reverbMix: 0.05 }),
  },
  {
    id: 'sludge-yell', name: 'Sludge Yell', genre: 'metal-sludge', role: 'lead',
    description: 'Raw, strained yell in a big dirty room.',
    tip: 'Push from the chest and let it crack.',
    chain: chain({ lowCut: 100, mid: 3, midFreq: 1500, compThreshold: -26, compRatio: 6, drive: 0.5, driveMix: 0.45, delayTime: '4n', delayFeedback: 0.3, delayMix: 0.12, reverbDecay: 2.8, reverbMix: 0.24 }),
  },
  {
    id: 'industrial-machine', name: 'Machine Shout', genre: 'metal-industrial', role: 'lead',
    description: 'Distorted, compressed, megaphone-tight shout.',
    tip: 'Stay on the grid, like the kick.',
    chain: chain({ gate: true, gateThreshold: -44, lowCut: 160, mid: 5, midFreq: 2000, high: -2, compThreshold: -28, compRatio: 8, drive: 0.6, driveMix: 0.6, doubler: 0.35, reverbDecay: 0.9, reverbMix: 0.08 }),
  },
  // Rock
  {
    id: 'rock-lead', name: 'Rock Lead', genre: 'rock', role: 'lead',
    description: 'Upfront, bright, a little grit, slapback and a plate.',
    tip: 'Sing it like you mean it, a little louder than feels polite.',
    chain: chain({ lowCut: 95, mid: 2, midFreq: 2500, high: 2.5, compThreshold: -23, compRatio: 5, deess: 0.4, drive: 0.15, driveMix: 0.25, delayTime: 'slap', delayFeedback: 0.12, delayMix: 0.12, reverbDecay: 1.8, reverbMix: 0.16 }),
  },
  {
    id: 'rock-blues', name: 'Bluesy Grit', genre: 'rock-blues', role: 'lead',
    description: 'Warm, raspy and close, in a small room.',
    tip: 'Bend into the notes like the guitar does.',
    chain: chain({ lowCut: 90, low: 1.5, mid: 2, midFreq: 1800, compThreshold: -22, compRatio: 4, drive: 0.25, driveMix: 0.3, reverbDecay: 1.4, reverbMix: 0.14 }),
  },
  {
    id: 'rock-grunge', name: 'Grunge Rasp', genre: 'rock-grunge', role: 'lead',
    description: 'Mumbled verse, torn chorus: doubled and compressed hard.',
    tip: 'Hold back in the verse so the chorus can tear.',
    chain: chain({ lowCut: 100, mid: 3, midFreq: 2000, compThreshold: -27, compRatio: 7, drive: 0.35, driveMix: 0.35, doubler: 0.4, reverbDecay: 1.3, reverbMix: 0.1 }),
  },
  {
    id: 'rock-arena', name: 'Arena Belt', genre: 'rock-hard', role: 'lead',
    description: 'High belted lead, wide doubles, a long delay.',
    tip: 'Hit the high note and hold it.',
    chain: chain({ lowCut: 100, high: 3, compThreshold: -22, compRatio: 5, deess: 0.45, doubler: 0.35, delayTime: '4n', delayFeedback: 0.3, delayMix: 0.14, reverbDecay: 2.8, reverbMix: 0.22 }),
  },
  {
    id: 'rock-double', name: 'Chorus Double', genre: 'rock', role: 'double',
    description: 'A tight second take under the lead for big choruses.',
    tip: 'Sing the chorus twice the same way; the double does the rest.',
    chain: chain({ lowCut: 120, high: 2, compThreshold: -24, compRatio: 6, doubler: 0.5, chorus: 0.1, reverbDecay: 1.8, reverbMix: 0.16 }),
  },
  {
    id: 'rock-classic', name: 'Seventies Plate', genre: 'rock-classic', role: 'lead',
    description: 'Warm, confident lead on a bright plate with a tape slap.',
    tip: 'Swagger. Lean on the ends of the lines.',
    chain: chain({ lowCut: 90, mid: 1.5, midFreq: 2200, high: 2, compThreshold: -22, compRatio: 4, drive: 0.12, driveMix: 0.2, delayTime: 'slap', delayFeedback: 0.15, delayMix: 0.14, reverbDecay: 2.2, reverbMix: 0.2 }),
  },
  {
    id: 'rock-stoner', name: 'Desert Haze', genre: 'rock-stoner', role: 'lead',
    description: 'Hazy lead with long echoes, sitting back in the fuzz.',
    tip: 'Lazy timing, behind the beat.',
    chain: chain({ lowCut: 110, mid: 2, midFreq: 1400, high: -1, compThreshold: -24, compRatio: 5, drive: 0.25, driveMix: 0.3, delayTime: '4n.', delayFeedback: 0.4, delayMix: 0.18, reverbDecay: 2.6, reverbMix: 0.22 }),
  },
  {
    id: 'rock-alt', name: 'Alt Rock Lead', genre: 'rock-alt', role: 'lead',
    description: 'Natural, doubled, a bit of room: the nineties radio sound.',
    tip: 'Talk-sing the verse, open up in the chorus.',
    chain: chain({ lowCut: 95, mid: 1.5, midFreq: 2400, high: 2.5, compThreshold: -23, compRatio: 5, deess: 0.4, doubler: 0.3, reverbDecay: 1.6, reverbMix: 0.14 }),
  },
  {
    id: 'rock-garage', name: 'Garage Yelp', genre: 'rock-garage', role: 'lead',
    description: 'Thin, trashy, overdriven with a short slap.',
    tip: 'Yelp it. Perfect pitch is not the point.',
    chain: chain({ lowCut: 160, mid: 4, midFreq: 2600, high: 1, compThreshold: -26, compRatio: 6, drive: 0.4, driveMix: 0.4, delayTime: 'slap', delayFeedback: 0.2, delayMix: 0.18, reverbDecay: 1, reverbMix: 0.1 }),
  },
  {
    id: 'rock-southern', name: 'Southern Drawl', genre: 'rock-southern', role: 'lead',
    description: 'Warm and roomy with a little rasp.',
    tip: 'Let the vowels stretch.',
    chain: chain({ lowCut: 85, low: 1.5, mid: 1.5, midFreq: 1900, compThreshold: -22, compRatio: 4, drive: 0.15, driveMix: 0.25, reverbDecay: 1.8, reverbMix: 0.17 }),
  },
  {
    id: 'acoustic-intimate', name: 'Intimate Acoustic', genre: 'acoustic', role: 'lead',
    description: 'Close, warm and natural, with a soft room.',
    tip: 'Sit close to the mic and sing softly; let the guitar breathe.',
    chain: chain({ lowCut: 80, low: 1, high: 2, compThreshold: -20, compRatio: 3, deess: 0.35, reverbDecay: 1.6, reverbMix: 0.15 }),
  },
  // Punk
  {
    id: 'punk-raw', name: 'Raw Snarl', genre: 'punk', role: 'lead',
    description: 'In-your-face and a little dirty, like a cranked PA in a small club.',
    tip: 'One take with energy beats five careful ones. Don\'t fix the cracks.',
    chain: chain({ lowCut: 150, highCut: 14000, mid: 4, midFreq: 2000, compThreshold: -24, compRatio: 6, drive: 0.4, driveMix: 0.45, delayTime: 'slap', delayFeedback: 0.1, delayMix: 0.15, reverbDecay: 0.9, reverbMix: 0.1 }),
  },
  {
    id: 'punk-gang', name: 'Gang Vocals', genre: 'punk', role: 'gang',
    description: 'Wide crowd shout: stack several takes on this track for "HEY!" moments.',
    tip: 'Record 3–4 takes, move around the room between them, and keep them all.',
    chain: chain({ lowCut: 200, mid: 2, midFreq: 1500, compThreshold: -26, compRatio: 6, drive: 0.25, driveMix: 0.3, doubler: 0.6, chorus: 0.3, reverbDecay: 1.6, reverbMix: 0.25, output: -2 }),
  },
  // Drum & bass
  {
    id: 'dnb-mc', name: 'MC Hype', genre: 'drum-and-bass', role: 'lead',
    description: 'Tight, bright MC vocal that cuts through a heavy bassline.',
    tip: 'Ride the rhythm of the breaks. Keep phrases short and leave gaps for the drop.',
    chain: chain({ gate: true, gateThreshold: -48, lowCut: 160, mid: 2, midFreq: 3000, high: 4, compThreshold: -26, compRatio: 6, compAttack: 0.003, deess: 0.5, drive: 0.15, driveMix: 0.25, delayTime: '8n', delayFeedback: 0.2, delayMix: 0.1, reverbDecay: 1.2, reverbMix: 0.1 }),
  },
  {
    id: 'dnb-liquid', name: 'Liquid Diva', genre: 'drum-and-bass', role: 'lead',
    description: 'Airy, soulful topline with ping-pong delays and a long shimmer tail.',
    tip: 'Long notes work here. Let the delay finish your phrases.',
    chain: chain({ lowCut: 120, high: 5, deess: 0.55, chorus: 0.2, doubler: 0.15, delayTime: '4n.', delayFeedback: 0.4, delayMix: 0.25, pingPong: true, reverbDecay: 4, reverbPreDelay: 0.05, reverbMix: 0.35 }),
  },
  // Reggaeton
  {
    id: 'reggaeton-lead', name: 'Perreo Lead', genre: 'reggaeton', role: 'lead',
    description: 'Glossy, upfront lead with quarter-note delay throws.',
    tip: 'Pitch correction is the classic sound here; it\'s on the roadmap. For now, sing it confident and close.',
    chain: chain({ lowCut: 110, low: -1, mid: -1, midFreq: 500, high: 4, compThreshold: -22, compRatio: 4, deess: 0.5, doubler: 0.15, delayTime: '4n', delayFeedback: 0.3, delayMix: 0.18, pingPong: true, reverbDecay: 1.8, reverbMix: 0.16 }),
  },
  {
    id: 'reggaeton-throw', name: 'Delay Throw', genre: 'reggaeton', role: 'ad-lib',
    description: 'Ad-libs that echo across the stereo field at the end of lines.',
    tip: 'Record single words ("dale", "yeah") on this track right at the end of phrases.',
    chain: chain({ lowCut: 250, highCut: 10000, high: 2, compThreshold: -24, compRatio: 5, delayTime: '4n.', delayFeedback: 0.5, delayMix: 0.45, pingPong: true, reverbDecay: 2.5, reverbMix: 0.25, output: -3 }),
  },
  // Darkwave
  {
    id: 'darkwave-lead', name: 'Batcave Lead', genre: 'darkwave', role: 'lead',
    description: 'Cold, chorused lead floating over the pulse, long dark reverb.',
    tip: 'Sing detached and a little behind the beat. Let the echo finish your lines.',
    chain: chain({ lowCut: 100, low: 1, mid: -2, midFreq: 700, high: 2.5, compThreshold: -20, compRatio: 4, deess: 0.4, drive: 0.1, driveMix: 0.2, chorus: 0.45, doubler: 0.2, delayTime: '8n.', delayFeedback: 0.35, delayMix: 0.22, reverbDecay: 4.2, reverbPreDelay: 0.05, reverbMix: 0.38 }),
  },
  {
    id: 'darkwave-whisper', name: 'Graveyard Whisper', genre: 'darkwave', role: 'double',
    description: 'Breathy, washed-out whisper double for verses and bridges.',
    tip: 'Get close to the mic and barely voice it. Keep it under the lead.',
    chain: chain({ lowCut: 250, highCut: 8000, high: 3, compThreshold: -28, compRatio: 6, deess: 0.3, chorus: 0.6, doubler: 0.5, delayTime: '4n.', delayFeedback: 0.4, delayMix: 0.3, pingPong: true, reverbDecay: 5, reverbMix: 0.5, output: -5 }),
  },
  // EBM
  {
    id: 'ebm-shout', name: 'Factory Shout', genre: 'ebm', role: 'lead',
    description: 'Distorted, gated bark that marches with the sequencer.',
    tip: 'Short phrases, on the grid, like orders. The gate keeps it machine-tight.',
    chain: chain({ gate: true, gateThreshold: -40, lowCut: 180, highCut: 9000, mid: 5, midFreq: 1600, compThreshold: -26, compRatio: 8, compAttack: 0.002, compRelease: 0.07, drive: 0.6, driveMix: 0.55, delayTime: '16n', delayFeedback: 0.25, delayMix: 0.12, reverbDecay: 1.1, reverbMix: 0.12 }),
  },
  {
    id: 'ebm-robot', name: 'Machine Double', genre: 'ebm', role: 'double',
    description: 'Octave-down double that turns the lead into a machine chorus.',
    tip: 'Stack it under the shout at the same rhythm for the classic body-music stack.',
    chain: chain({ gate: true, gateThreshold: -42, lowCut: 120, highCut: 7000, low: 2, mid: 2, midFreq: 1000, compThreshold: -28, compRatio: 8, drive: 0.5, driveMix: 0.5, octaveDown: 0.65, doubler: 0.3, reverbDecay: 0.9, reverbMix: 0.1, output: -3 }),
  },
  // Darksynth
  {
    id: 'darksynth-lead', name: 'Neon Dread Lead', genre: 'darksynth', role: 'lead',
    description: 'Big cinematic lead: wide double, dotted echoes, huge hall.',
    tip: 'Hold long notes over the toms. This chain is built for slow, wide lines.',
    chain: chain({ lowCut: 90, low: 1.5, mid: -1.5, midFreq: 500, high: 3.5, compThreshold: -22, compRatio: 5, deess: 0.45, drive: 0.12, driveMix: 0.25, chorus: 0.3, doubler: 0.35, delayTime: '4n.', delayFeedback: 0.45, delayMix: 0.28, pingPong: true, reverbDecay: 4.8, reverbPreDelay: 0.06, reverbMix: 0.4 }),
  },
  {
    id: 'darksynth-choir', name: 'Synth Choir Double', genre: 'darksynth', role: 'harmony',
    description: 'Pad-like harmony stack that blends into the detuned saws.',
    tip: 'Sing the root and fifth of each chord; keep it quieter than the lead.',
    chain: chain({ lowCut: 200, highCut: 10000, high: 2, compThreshold: -24, compRatio: 4, deess: 0.55, chorus: 0.65, doubler: 0.55, delayTime: '2n', delayFeedback: 0.35, delayMix: 0.25, reverbDecay: 5.5, reverbMix: 0.5, output: -6 }),
  },
  // Phonk
  {
    id: 'phonk-chop', name: 'Memphis Chop', genre: 'phonk', role: 'lead',
    description: 'Pitched-down, gritty chant that rides the cowbell.',
    tip: 'Short repeated phrases. Let the octave-down do the menace.',
    chain: chain({ lowCut: 120, highCut: 8000, low: 2, mid: 1, midFreq: 900, compThreshold: -24, compRatio: 6, deess: 0.3, drive: 0.35, driveMix: 0.4, octaveDown: 0.55, delayTime: '8n.', delayFeedback: 0.3, delayMix: 0.15, reverbDecay: 1.6, reverbMix: 0.2 }),
  },
  {
    id: 'phonk-adlib', name: 'Drift Ad-Lib', genre: 'phonk', role: 'ad-lib',
    description: 'Echoed shouts bouncing over the 808.',
    tip: 'Single words at the end of bars; the ping-pong delay does the rest.',
    chain: chain({ lowCut: 200, highCut: 9000, mid: 2, midFreq: 1400, compThreshold: -26, compRatio: 5, deess: 0.35, drive: 0.25, driveMix: 0.3, delayTime: '4n.', delayFeedback: 0.45, delayMix: 0.4, pingPong: true, reverbDecay: 2, reverbMix: 0.25, output: -3 }),
  },
  // Norteño
  {
    id: 'norteno-lead', name: 'Cantina Lead', genre: 'norteno', role: 'lead',
    description: 'Bright, upfront vocal with a short room, like a cantina PA.',
    tip: 'Sing out and smile through it. Keep phrases on the polka bounce.',
    chain: chain({ lowCut: 90, low: 1, mid: 1.5, midFreq: 1100, high: 2, compThreshold: -20, compRatio: 4, deess: 0.4, delayTime: '8n', delayFeedback: 0.2, delayMix: 0.1, reverbDecay: 1.2, reverbMix: 0.15 }),
  },
  {
    id: 'norteno-harmony', name: 'Segunda Voz', genre: 'norteno', role: 'harmony',
    description: 'Third-above harmony double, tucked under the lead.',
    tip: 'Sing the third above the melody and keep it a step quieter.',
    chain: chain({ lowCut: 180, highCut: 10000, high: 1.5, compThreshold: -24, compRatio: 4, deess: 0.5, doubler: 0.25, delayTime: '8n', delayMix: 0.08, reverbDecay: 1.4, reverbMix: 0.18, output: -4 }),
  },
  // Shoegaze
  {
    id: 'shoegaze-buried', name: 'Buried Voice', genre: 'shoegaze', role: 'lead',
    description: 'Voice inside the guitar wall: washed, chorused, deliberately under.',
    tip: 'Sing soft and breathy, close to the mic. The guitars are the lead singer.',
    chain: chain({ lowCut: 160, highCut: 7500, mid: -2, midFreq: 800, high: 1.5, compThreshold: -26, compRatio: 5, deess: 0.55, chorus: 0.7, doubler: 0.45, delayTime: '4n.', delayFeedback: 0.4, delayMix: 0.3, pingPong: true, reverbDecay: 5.5, reverbPreDelay: 0.04, reverbMix: 0.55, output: -4 }),
  },
  {
    id: 'shoegaze-ghost', name: 'Ghost Harmony', genre: 'shoegaze', role: 'harmony',
    description: 'Wordless harmony wash that blends into the chords.',
    tip: 'Oohs and aahs on chord tones. If you can pick out the words, it is too loud.',
    chain: chain({ lowCut: 220, highCut: 8000, high: 2, compThreshold: -28, compRatio: 6, deess: 0.6, chorus: 0.8, doubler: 0.6, delayTime: '2n', delayFeedback: 0.35, delayMix: 0.3, reverbDecay: 6, reverbMix: 0.6, output: -7 }),
  },
  // Secondary genres
  {
    id: 'boom-bap-rap', name: 'Boom Bap Rap', genre: 'boom-bap', role: 'lead',
    description: 'Dry, warm, upfront rap vocal with a touch of tape grit.',
    tip: 'Keep reverb almost off. The words need to be clear.',
    chain: chain({ lowCut: 100, low: 1, mid: 1.5, midFreq: 1200, high: 2, compThreshold: -24, compRatio: 5, deess: 0.45, drive: 0.12, driveMix: 0.3, delayTime: '8n', delayMix: 0.06, reverbDecay: 0.8, reverbMix: 0.06 }),
  },
  {
    id: 'house-diva', name: 'House Plate', genre: 'house', role: 'lead',
    description: 'Bright vocal on a lush plate with an eighth-note echo.',
    tip: 'Hooks repeat in house. Record the hook once and copy it across the song.',
    chain: chain({ lowCut: 120, high: 4.5, deess: 0.5, chorus: 0.2, delayTime: '8n', delayFeedback: 0.35, delayMix: 0.18, reverbDecay: 3, reverbMix: 0.3 }),
  },
  // Utility
  {
    id: 'natural', name: 'Natural', genre: 'utility', role: 'lead',
    description: 'Clean and honest: a little compression, de-essing and room.',
    tip: 'A good start for any genre. Shape it from here.',
    chain: NATURAL,
  },
  {
    id: 'harmony-pad', name: 'Harmony Stack', genre: 'utility', role: 'harmony',
    description: 'Soft, wide backing harmony that tucks under the lead.',
    tip: 'Pan harmonies left and right, and keep them quieter than the lead.',
    chain: chain({ lowCut: 220, high: 2, compThreshold: -24, compRatio: 4, deess: 0.6, doubler: 0.35, chorus: 0.35, reverbDecay: 3, reverbMix: 0.35, output: -5 }),
  },
  {
    id: 'telephone', name: 'Telephone', genre: 'utility', role: 'fx',
    description: 'Thin, boxy "through a phone" effect for intros and breakdowns.',
    tip: 'Use it for one line, then switch back. Contrast is the trick.',
    chain: chain({ lowCut: 500, highCut: 3200, mid: 6, midFreq: 1600, compThreshold: -26, compRatio: 6, drive: 0.3, driveMix: 0.4, reverbMix: 0.05 }),
  },
  {
    id: 'megaphone', name: 'Megaphone', genre: 'utility', role: 'fx',
    description: 'Distorted bullhorn shout. Great for punk and metal intros.',
    tip: 'Shout it, don\'t sing it.',
    chain: chain({ lowCut: 600, highCut: 5000, mid: 8, midFreq: 1800, compThreshold: -28, compRatio: 10, drive: 0.75, driveMix: 0.8, reverbDecay: 1, reverbMix: 0.1, output: -4 }),
  },
]

export const MASTER_PRESETS: MasterPreset[] = [
  { id: 'master-balanced', name: 'Balanced', genre: 'utility', description: 'Gentle glue and a safe ceiling.', chain: { glueThreshold: -14, glueRatio: 2, low: 0, high: 0.5, ceiling: -1, drive: 2 } },
  { id: 'master-post-punk', name: 'Post Punk Dark', genre: 'post-punk', description: 'Warm low end, softened top, moderate loudness.', chain: { glueThreshold: -16, glueRatio: 2.5, low: 1.5, high: -1, ceiling: -1, drive: 3 } },
  { id: 'master-metal', name: 'Metal Wall', genre: 'metal', description: 'Dense and loud with a tight glue.', chain: { glueThreshold: -20, glueRatio: 4, low: 1, high: 1.5, ceiling: -0.8, drive: 6 } },
  { id: 'master-punk', name: 'Punk Loud', genre: 'punk', description: 'Mid-forward and pushed hard.', chain: { glueThreshold: -18, glueRatio: 3, low: 0, high: 1, ceiling: -0.8, drive: 5 } },
  { id: 'master-dnb', name: 'DnB Club', genre: 'drum-and-bass', description: 'Big sub, crisp top, loud for the club.', chain: { glueThreshold: -18, glueRatio: 3, low: 2.5, high: 2, ceiling: -0.8, drive: 6 } },
  { id: 'master-reggaeton', name: 'Reggaeton Gloss', genre: 'reggaeton', description: 'Round low end and a polished top.', chain: { glueThreshold: -16, glueRatio: 2.5, low: 2, high: 2, ceiling: -1, drive: 4 } },
  { id: 'master-darkwave', name: 'Darkwave Club', genre: 'darkwave', description: 'Deep pulse, softened top, club-loud glue.', chain: { glueThreshold: -17, glueRatio: 3, low: 2, high: 0.5, ceiling: -0.8, drive: 4 } },
  { id: 'master-phonk', name: 'Phonk Drift', genre: 'phonk', description: 'Huge sub, loud glue, cowbell on top.', chain: { glueThreshold: -18, glueRatio: 3.5, low: 2.5, high: 0.5, ceiling: -0.8, drive: 5 } },
  { id: 'master-norteno', name: 'Cantina Bright', genre: 'norteno', description: 'Bright and punchy with gentle glue.', chain: { glueThreshold: -15, glueRatio: 2, low: 0.5, high: 1.5, ceiling: -1, drive: 2 } },
  { id: 'master-shoegaze', name: 'Wall of Sound', genre: 'shoegaze', description: 'Dense wash, softened top, moderate loudness.', chain: { glueThreshold: -17, glueRatio: 2.5, low: 1, high: -0.5, ceiling: -1, drive: 4 } },
  { id: 'master-ebm', name: 'EBM Stomp', genre: 'ebm', description: 'Hard, mid-forward and pushed for the floor.', chain: { glueThreshold: -19, glueRatio: 4, low: 1.5, high: 1, ceiling: -0.8, drive: 6 } },
  { id: 'master-darksynth', name: 'Darksynth Wide', genre: 'darksynth', description: 'Huge low end and a bright cinematic top.', chain: { glueThreshold: -18, glueRatio: 3.5, low: 2.5, high: 2, ceiling: -0.8, drive: 5 } },
]

/** Presets the person made (by describing a sound or copying one from a song). Group id: 'mine'. */
let userPresets: VocalPreset[] = []

export function setUserPresets(list: VocalPreset[]) {
  userPresets = list
}

export function userVocalPresets(): VocalPreset[] {
  return userPresets
}

export function allVocalPresets(): VocalPreset[] {
  return [...VOCAL_PRESETS, ...userPresets]
}

export function getVocalPreset(id: string): VocalPreset {
  return allVocalPresets().find((preset) => preset.id === id) ?? VOCAL_PRESETS.find((preset) => preset.id === 'natural')!
}

export function getMasterPreset(id: string): MasterPreset {
  return MASTER_PRESETS.find((preset) => preset.id === id) ?? MASTER_PRESETS[0]
}

/** Presets for a genre (lead presets first), followed by the utility presets. */
export function presetsForGenre(genre: string): VocalPreset[] {
  const own = VOCAL_PRESETS.filter((preset) => preset.genre === genre || (genre.startsWith('metal-') && preset.genre === 'metal'))
  return [...own, ...VOCAL_PRESETS.filter((preset) => preset.genre === 'utility')]
}

/** The preset a new vocal track gets for a genre and track role. */
export function defaultPresetFor(genre: string, role: VocalPreset['role'] = 'lead'): VocalPreset {
  const family = genre.startsWith('metal-') ? 'metal' : genre.startsWith('rock-') ? 'rock' : undefined
  for (const id of family ? [genre, family] : [genre]) {
    const own = VOCAL_PRESETS.filter((preset) => preset.genre === id)
    const found = own.find((preset) => preset.role === role) ?? own.find((preset) => preset.role === 'lead')
    if (found) return found
  }
  return getVocalPreset('natural')
}

/** Delay length in seconds for a tempo. */
export function delaySeconds(time: DelayTime, bpm: number): number {
  const beat = 60 / bpm
  const lengths: Record<DelayTime, number> = { slap: 0.11, '16n': beat / 4, '8n': beat / 2, '8n.': beat * 0.75, '4n': beat, '4n.': beat * 1.5, '2n': beat * 2 }
  return Math.min(lengths[time], 1.9)
}

export const DELAY_LABELS: Record<DelayTime, string> = { slap: 'Slapback', '16n': '1/16', '8n': '1/8', '8n.': '1/8 dotted', '4n': '1/4', '4n.': '1/4 dotted', '2n': '1/2' }
