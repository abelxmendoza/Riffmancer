import { kit, patch } from './patches.js'
import type { GenreDefinition } from './types'

/** Djent: one of the ten metal kinds. Bass doubles the riff; solo style 'djent'. */
export const djent: GenreDefinition = {
  id: 'metal-djent',
  name: 'Djent',
  tagline: 'Polyrhythmic chugs, gated silence, machine-tight.',
  primary: false,
  family: 'metal',
  tuning: { label: 'Drop A (7-string, 5 down)', semitonesDown: 5 },
  amp: 'Noise-gated modern stack',
  bassDoublesRiff: true,
  soloStyle: 'djent',
  bpm: { min: 120, max: 170, default: 145 },
  swing: 0,
  key: { root: 8, scale: 'phrygian' },
  progression: [1, 1, 1, 2],
  voicing: 'power',
  drums: {
    main: { kick: 'X..X..X...X..X..', snare: '....X.......X...', closedHat: 'x...x...x...x...', crash: 'X...............' },
    alt: { kick: 'X.X..X.X..X..X..', snare: '........X.......', crash: 'X...............', closedHat: '..x...x...x...x.' },
    fill: { kick: 'X..X..X...Xxxxxx', tomHigh: 'x...x...x.......', tomLow: '........x...x...', snare: '............XXXX' },
  },
  bass: 'R..R..R...R..R..',
  chords: 'm..m..m...m..m..',
  sounds: {
    bass: patch('Djent bass', { wave: 'sawtooth', octave: 0, filterEnv: 0.5, decay: 0.14, sustain: 0.65, reverb: 0, volume: -9, cutoff: 650, drive: 0.72, release: 0.03 }),
    chords: patch('Djent rhythm guitar', { wave: 'fatsawtooth', attack: 0.002, decay: 0.28, sustain: 0.72, resonance: 2, filterEnv: 0.35, reverb: 0.1, volume: -16, cutoff: 2600, drive: 0.93, cabinet: 4600, pick: 1, release: 0.03, spread: 8 }),
    lead: patch('Djent lead guitar', { wave: 'fatsawtooth', spread: 10, attack: 0.004, decay: 0.2, sustain: 0.82, release: 0.25, filterEnv: 0.45, glide: 0.03, volume: -17, cutoff: 3600, drive: 0.82, delay: 0.4, reverb: 0.25 }),
    kit: kit({ kickPunch: 1, hatDecay: 0.04, kickPitch: 34, kickDecay: 0.1, snareBrightness: 6200, drive: 0.15, room: 0.08 }),
  },
  tips: ['The silence between chugs is the riff. Gate it tight.', 'Kick and guitar hit together, off the grid on purpose.'],
}
