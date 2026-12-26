import { kit, patch } from './patches.js'
import type { GenreDefinition } from './types'

/**
 * Darksynth: tom-heavy drums, Reese-style bass, detuned saw lead.
 * Patch parameters are hand-designed for the Tone.js synth, inspired by
 * LMMS community presets (Reese bass, saw pads on lmms.io/lsp) — no
 * third-party preset data is copied; see tools/xpf-convert.py for
 * importing .xpf presets as a starting point.
 */
export const darksynth: GenreDefinition = {
  id: 'darksynth',
  name: 'Darksynth',
  tagline: 'Cinematic dread: floor toms, Reese bass, detuned saw lead.',
  primary: true,
  bpm: { min: 100, max: 120, default: 110 },
  swing: 0,
  key: { root: 1, scale: 'minor' },
  progression: [1, 6, 7, 1],
  voicing: 'triad',
  drums: {
    main: {
      kick: 'X.....X.X.......',
      snare: '....X.......X...',
      tomLow: 'x.x...x.x.x...x.',
      tomHigh: '......x.......x.',
      closedHat: 'x.x.x.x.x.x.x.x.',
    },
    alt: {
      kick: 'X...X...X...X...',
      snare: '....X.......X...',
      tomLow: 'x.x.x.x.x.x.x.x.',
      openHat: '..x...x...x...x.',
    },
    fill: {
      kick: 'X...............',
      snare: '....X...........',
      tomHigh: 'x.x.x.x.........',
      tomLow: '........x.x.xxXX',
    },
  },
  bass: 'R-------R---5---',
  chords: 'X---------------',
  sounds: {
    bass: patch('Reese bass', { wave: 'fatsawtooth', spread: 35, octave: -1, attack: 0.01, decay: 0.5, sustain: 0.75, release: 0.4, cutoff: 1100, resonance: 3, filterEnv: 1.2, filterDecay: 0.4, drive: 0.4, reverb: 0.15, volume: -10 }),
    chords: patch('Darksynth pad', { wave: 'fatsawtooth', spread: 32, attack: 0.25, decay: 1.0, sustain: 0.6, release: 1.8, cutoff: 2800, filterEnv: 0.5, chorus: 0.6, delay: 0.2, reverb: 0.65, volume: -6 }),
    lead: patch('Detuned saw lead', { wave: 'fatsawtooth', spread: 40, cutoff: 3000, filterEnv: 0.8, decay: 0.4, sustain: 0.55, release: 0.5, chorus: 0.35, delay: 0.45, reverb: 0.5, glide: 0.05, volume: -7 }),
    kit: kit({ kickPitch: 36, kickDecay: 0.36, kickPunch: 0.7, snareTone: 0.4, snareDecay: 0.3, snareBrightness: 4200, hatDecay: 0.06, drive: 0.25, room: 0.45 }),
  },
  tips: [
    'Let the toms carry the groove and play slow, wide lead lines with lots of echo.',
    'The Reese bass is two detuned saws beating against each other — hold roots and let it growl.',
    'Beat B is the driving chase scene; beat A is the dread before it.',
  ],
}
