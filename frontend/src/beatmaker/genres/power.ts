import { kit, patch } from './patches.js'
import type { GenreDefinition } from './types'

/** Power Metal: one of the ten metal kinds. Bass doubles the riff; solo style 'shred'. */
export const powerMetal: GenreDefinition = {
  id: 'metal-power',
  name: 'Power Metal',
  tagline: 'Double-kick gallop, soaring leads, heroic choruses.',
  primary: false,
  family: 'metal',
  tuning: { label: 'E standard, bright', semitonesDown: 0 },
  amp: 'Bright lead stack',
  bassDoublesRiff: true,
  soloStyle: 'shred',
  bpm: { min: 160, max: 210, default: 185 },
  swing: 0,
  key: { root: 2, scale: 'minor' },
  progression: [1, 6, 3, 7],
  voicing: 'power',
  drums: {
    main: { kick: 'xxxxxxxxxxxxxxxx', snare: '....X.......X...', closedHat: 'x.x.x.x.x.x.x.x.', crash: 'X...............' },
    alt: { kick: 'X.xxX.xxX.xxX.xx', snare: '....X.......X...', ride: 'x.x.x.x.x.x.x.x.', crash: 'X.......x.......' },
    fill: { kick: 'xxxxxxxxxxxxxxxx', tomHigh: 'x.x.x.x.........', tomLow: '........x.x.x.x.', snare: '............XXXX' },
  },
  bass: 'RRRRRRRRRRRRRRRR',
  chords: 'X.mmX.mmX.mmX.mm',
  sounds: {
    bass: patch('Power Metal bass', { wave: 'sawtooth', octave: 0, filterEnv: 0.5, decay: 0.14, sustain: 0.65, release: 0.06, reverb: 0, volume: -9, cutoff: 1000, drive: 0.58 }),
    chords: patch('Power Metal rhythm guitar', { wave: 'fatsawtooth', attack: 0.002, decay: 0.28, sustain: 0.72, release: 0.05, resonance: 2, filterEnv: 0.35, reverb: 0.1, volume: -16, cutoff: 3500, drive: 0.82, cabinet: 6000, pick: 0.85, spread: 12 }),
    lead: patch('Power Metal lead guitar', { wave: 'fatsawtooth', spread: 10, attack: 0.004, decay: 0.2, sustain: 0.82, release: 0.25, filterEnv: 0.45, glide: 0.03, volume: -17, cutoff: 4300, drive: 0.8, delay: 0.4, reverb: 0.4, chorus: 0.25 }),
    kit: kit({ kickPunch: 1, hatDecay: 0.04, kickPitch: 43, kickDecay: 0.12, snareBrightness: 6000, drive: 0.12, room: 0.35 }),
  },
  tips: ['Double-kick 16ths under everything. Heroic or nothing.', 'Choruses lift: major-feeling chords over the gallop.'],
}
