import { kit, patch } from './patches.js'
import type { GenreDefinition } from './types'

/** Thrash Metal: one of the ten metal kinds. Bass doubles the riff; solo style 'shred'. */
export const thrashMetal: GenreDefinition = {
  id: 'metal-thrash',
  name: 'Thrash Metal',
  tagline: 'Fast palm-muted gallops, skank beat, gang-shout energy.',
  primary: false,
  family: 'metal',
  tuning: { label: 'E standard', semitonesDown: 0 },
  amp: 'Cranked Marshall-style stack',
  bassDoublesRiff: true,
  soloStyle: 'shred',
  bpm: { min: 170, max: 220, default: 190 },
  swing: 0,
  key: { root: 4, scale: 'phrygian' },
  progression: [1, 1, 2, 7],
  voicing: 'power',
  drums: {
    main: { kick: 'X.x.X.x.X.x.X.x.', snare: '..X...X...X...X.', closedHat: 'x.x.x.x.x.x.x.x.', crash: 'X...............' },
    alt: { kick: 'XxxxXxxxXxxxXxxx', snare: '....X.......X...', ride: 'x.x.x.x.x.x.x.x.', crash: 'X.......x.......' },
    fill: { kick: 'X.x.x.x.xxxxxxxx', tomHigh: 'x.x.x.x.........', tomLow: '........x.x.x.x.', snare: '............XXXX' },
  },
  bass: 'R.RRR.RRR.RRR.RR',
  chords: 'X.mmX.mmX.mmX.mm',
  sounds: {
    bass: patch('Thrash Metal bass', { wave: 'sawtooth', octave: 0, filterEnv: 0.5, decay: 0.14, sustain: 0.65, release: 0.06, reverb: 0, volume: -9, cutoff: 1000, drive: 0.65 }),
    chords: patch('Thrash Metal rhythm guitar', { wave: 'fatsawtooth', attack: 0.002, decay: 0.28, sustain: 0.72, release: 0.05, resonance: 2, filterEnv: 0.35, reverb: 0.1, volume: -16, cutoff: 3400, drive: 0.9, cabinet: 5600, pick: 0.9, spread: 10 }),
    lead: patch('Thrash Metal lead guitar', { wave: 'fatsawtooth', spread: 10, attack: 0.004, decay: 0.2, sustain: 0.82, release: 0.25, filterEnv: 0.45, glide: 0.03, volume: -17, cutoff: 4000, drive: 0.88, delay: 0.25, cabinet: 6000, pick: 0.8 }),
    kit: kit({ kickPunch: 1, hatDecay: 0.04, kickPitch: 42, snareBrightness: 6000, drive: 0.2, room: 0.15 }),
  },
  tips: ['Gallop the low string: chug-chug-chug, accent on the beat.', 'Beat B is the double-kick charge. Tempo past 200 is thrash territory.'],
}
