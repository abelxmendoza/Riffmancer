import { kit, patch } from './patches.js'
import type { GenreDefinition } from './types'

/** Metalcore: one of the ten metal kinds. Bass doubles the riff; solo style 'shred'. */
export const metalcore: GenreDefinition = {
  id: 'metal-metalcore',
  name: 'Metalcore',
  tagline: 'Breakdowns, double-kick bursts, melodic choruses.',
  primary: false,
  family: 'metal',
  tuning: { label: 'Drop C (2 down)', semitonesDown: 2 },
  amp: 'Tight modern high-gain',
  bassDoublesRiff: true,
  soloStyle: 'shred',
  bpm: { min: 140, max: 190, default: 165 },
  swing: 0,
  key: { root: 2, scale: 'minor' },
  progression: [1, 6, 3, 7],
  voicing: 'power',
  drums: {
    main: { kick: 'X..X..X.X..X..X.', snare: '....X.......X...', closedHat: 'x.x.x.x.x.x.x.x.', crash: 'X...............' },
    alt: { kick: 'X..x..X...x.X...', snare: '........X.......', crash: 'X.......x.......', closedHat: 'x...x...x...x...' },
    fill: { kick: 'X.x.x.x.xxxxxxxx', tomHigh: 'x.x.x.x.........', tomLow: '........x.x.x.x.', snare: '............XXXX' },
  },
  bass: 'R..R..R.R..R..R.',
  chords: 'X..m..X.m..X..m.',
  sounds: {
    bass: patch('Metalcore bass', { wave: 'sawtooth', octave: 0, filterEnv: 0.5, decay: 0.14, sustain: 0.65, release: 0.06, reverb: 0, volume: -9, cutoff: 850, drive: 0.7 }),
    chords: patch('Metalcore rhythm guitar', { wave: 'fatsawtooth', attack: 0.002, decay: 0.28, sustain: 0.72, release: 0.05, resonance: 2, filterEnv: 0.35, reverb: 0.1, volume: -16, cutoff: 3000, drive: 0.94, cabinet: 5000, pick: 0.95, spread: 12 }),
    lead: patch('Metalcore lead guitar', { wave: 'fatsawtooth', spread: 10, attack: 0.004, decay: 0.2, sustain: 0.82, release: 0.25, filterEnv: 0.45, glide: 0.03, volume: -17, cutoff: 3800, drive: 0.85, delay: 0.35, reverb: 0.35 }),
    kit: kit({ kickPunch: 1, hatDecay: 0.04, kickPitch: 38, kickDecay: 0.14, snareBrightness: 5800, drive: 0.2, room: 0.2 }),
  },
  tips: ['Beat A syncopates like a breakdown. Chug where the kick lands.', 'Choruses go melodic: same key, cleaner lead over the top.'],
}
