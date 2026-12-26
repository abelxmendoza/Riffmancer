import { kit, patch } from './patches.js'
import type { GenreDefinition } from './types'

/** Groove Metal: one of the ten metal kinds. Bass doubles the riff; solo style 'shred'. */
export const grooveMetal: GenreDefinition = {
  id: 'metal-groove',
  name: 'Groove Metal',
  tagline: 'Mid-tempo stomp, syncopated riffs, headbang pocket.',
  primary: false,
  family: 'metal',
  tuning: { label: 'Drop D (2 down)', semitonesDown: 2 },
  amp: 'Mid-heavy crunch stack',
  bassDoublesRiff: true,
  soloStyle: 'shred',
  bpm: { min: 100, max: 150, default: 125 },
  swing: 0,
  key: { root: 4, scale: 'minor' },
  progression: [1, 1, 6, 7],
  voicing: 'power',
  drums: {
    main: { kick: 'X..x..X.X..x....', snare: '....X.......X...', closedHat: 'x.x.x.x.x.x.x.x.', crash: 'X...............' },
    alt: { kick: 'XxxxXxxxXxxxXxxx', snare: '....X.......X...', ride: 'x...x...x...x...', crash: 'X.......x.......' },
    fill: { kick: 'X..x..X.xxxxxxxx', tomHigh: 'x.x.x.x.........', tomLow: '........x.x.x.x.', snare: '............XXXX' },
  },
  bass: 'R..r..R.R..r....',
  chords: 'X..m..X.m..m....',
  sounds: {
    bass: patch('Groove Metal bass', { wave: 'sawtooth', octave: 0, filterEnv: 0.5, decay: 0.14, sustain: 0.65, release: 0.06, reverb: 0, volume: -9, cutoff: 900, drive: 0.66 }),
    chords: patch('Groove Metal rhythm guitar', { wave: 'fatsawtooth', attack: 0.002, decay: 0.28, sustain: 0.72, release: 0.05, resonance: 2, filterEnv: 0.35, reverb: 0.1, volume: -16, cutoff: 2900, drive: 0.9, cabinet: 5100, pick: 0.85, spread: 12 }),
    lead: patch('Groove Metal lead guitar', { wave: 'fatsawtooth', spread: 10, attack: 0.004, decay: 0.2, sustain: 0.82, release: 0.25, filterEnv: 0.45, glide: 0.03, volume: -17, cutoff: 3700, drive: 0.86, delay: 0.3, reverb: 0.3 }),
    kit: kit({ kickPunch: 1, hatDecay: 0.04, kickPitch: 39, snareBrightness: 5500, drive: 0.2, room: 0.22 }),
  },
  tips: ['Stomp in the pocket: riff and kick locked together.', 'Beat B opens the double-kick throttle.'],
}
