import { kit, patch } from './patches'
import type { GenreDefinition } from './types'

/**
 * Darkwave: goth-club four-on-the-floor with a driving 16th-note bass.
 * Patch parameters are hand-designed for the Tone.js synth, inspired by
 * LMMS community presets (TB-303-style acid bass, saw pads, techno kicks
 * on lmms.io/lsp) — no third-party preset data is copied; see
 * tools/xpf-convert.py for importing .xpf presets as a starting point.
 */
export const darkwave: GenreDefinition = {
  id: 'darkwave',
  name: 'Darkwave',
  tagline: 'Goth club pulse: four on the floor, driving bass, cold saw pads.',
  primary: true,
  bpm: { min: 120, max: 135, default: 128 },
  swing: 0,
  key: { root: 9, scale: 'minor' },
  progression: [1, 6, 3, 7],
  voicing: 'triad',
  drums: {
    main: {
      kick: 'X...X...X...X...',
      snare: '....X.......X...',
      closedHat: 'x...x...x...x...',
      openHat: '..x...x...x...x.',
    },
    alt: {
      kick: 'X...X...X...X...',
      snare: '....X.......X...',
      tomLow: 'x.x.x.x.x.x.x.x.',
      closedHat: '..x...x...x...x.',
    },
    fill: {
      kick: 'X...X...X.......',
      snare: '....X.......x.xX',
      tomHigh: '............x...',
      tomLow: '..............x.',
    },
  },
  bass: 'RrRrRrRrRrRr8rRr',
  chords: 'X..x......x.....',
  sounds: {
    bass: patch('Batcave drive bass', { wave: 'sawtooth', octave: -1, cutoff: 900, resonance: 6, filterEnv: 2.2, filterDecay: 0.12, decay: 0.18, sustain: 0.35, release: 0.12, drive: 0.35, chorus: 0.15, reverb: 0.1, volume: -7 }),
    chords: patch('Midnight saw pad', { wave: 'fatsawtooth', spread: 28, attack: 0.08, decay: 0.9, sustain: 0.55, release: 1.2, cutoff: 2200, filterEnv: 0.6, chorus: 0.7, delay: 0.25, reverb: 0.55, volume: -15 }),
    lead: patch('Goth club lead', { wave: 'sawtooth', cutoff: 2800, filterEnv: 0.8, decay: 0.35, sustain: 0.5, chorus: 0.6, delay: 0.4, reverb: 0.5, glide: 0.03, volume: -13 }),
    // Big room on the kit is the gated-reverb snare approximation.
    kit: kit({ kickPitch: 33, kickDecay: 0.38, kickPunch: 0.65, snareTone: 0.45, snareDecay: 0.28, snareBrightness: 5200, hatDecay: 0.05, drive: 0.15, room: 0.5 }),
  },
  tips: [
    'The bass never stops: 16th notes on the root are the whole engine. Play sparse, high synth lines over it.',
    'Degrees 1-6-3-7 in A minor is the classic darkwave loop. Hold one chord and let the band cycle.',
    'Switch to beat B for the floor-tom breakdown, then fill back into the pulse.',
  ],
}
