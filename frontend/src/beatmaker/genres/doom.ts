import { kit, patch } from './patches.js'
import type { GenreDefinition } from './types'

/** Doom Metal: one of the ten metal kinds. Bass doubles the riff; solo style 'doom'. */
export const doomMetal: GenreDefinition = {
  id: 'metal-doom',
  name: 'Doom Metal',
  tagline: 'Glacial riffs, huge sustain, drums like falling trees.',
  primary: false,
  family: 'metal',
  tuning: { label: 'C standard (4 down)', semitonesDown: 4 },
  amp: 'Vintage fuzz stack, sagging',
  bassDoublesRiff: true,
  soloStyle: 'doom',
  bpm: { min: 50, max: 90, default: 65 },
  swing: 0,
  key: { root: 3, scale: 'phrygian' },
  progression: [1, 1, 6, 7],
  voicing: 'power',
  drums: {
    main: { kick: 'X...............', snare: '........X.......', ride: 'x.......x.......', crash: 'X...............' },
    alt: { kick: 'X......x........', snare: '........X.......', tomLow: '..............x.', crash: 'X.......x.......' },
    fill: { kick: 'X...............', tomHigh: '............x...', tomLow: '..............X.', snare: '............x...' },
  },
  bass: 'R---------------',
  chords: 'X---------------',
  sounds: {
    bass: patch('Doom Metal bass', { wave: 'sawtooth', octave: 0, filterEnv: 0.5, decay: 0.14, reverb: 0, volume: -9, cutoff: 500, drive: 0.7, sustain: 0.95, release: 0.4 }),
    chords: patch('Doom Metal rhythm guitar', { wave: 'fatsawtooth', attack: 0.002, decay: 0.28, resonance: 2, filterEnv: 0.35, volume: -16, cutoff: 1600, drive: 0.85, cabinet: 3000, sustain: 0.95, release: 0.5, spread: 20, reverb: 0.25 }),
    lead: patch('Doom Metal lead guitar', { wave: 'fatsawtooth', spread: 10, attack: 0.004, decay: 0.2, release: 0.25, filterEnv: 0.45, volume: -17, cutoff: 2400, drive: 0.8, delay: 0.45, reverb: 0.5, glide: 0.08, sustain: 0.95 }),
    kit: kit({ kickPunch: 1, hatDecay: 0.04, kickPitch: 32, kickDecay: 0.5, snareTone: 0.3, snareDecay: 0.3, drive: 0.2, room: 0.45 }),
  },
  tips: ['One riff, played like it weighs a ton. Let every chord ring out.', 'The solo is bends and space. Slow is heavy.'],
}
