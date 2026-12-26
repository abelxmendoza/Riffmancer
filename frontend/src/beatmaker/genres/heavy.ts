import { kit, patch } from './patches.js'
import type { GenreDefinition } from './types'

/** Heavy Metal: one of the ten metal kinds. Bass doubles the riff; solo style 'melodic'. */
export const heavyMetal: GenreDefinition = {
  id: 'metal-heavy',
  name: 'Heavy Metal',
  tagline: 'Classic gallop, twin-lead harmonies, arena choruses.',
  primary: false,
  family: 'metal',
  tuning: { label: 'E standard', semitonesDown: 0 },
  amp: 'British crunch stack',
  bassDoublesRiff: true,
  soloStyle: 'melodic',
  bpm: { min: 110, max: 160, default: 135 },
  swing: 0,
  key: { root: 4, scale: 'minor' },
  progression: [1, 6, 7, 1],
  voicing: 'power',
  drums: {
    main: { kick: 'X.xxX.xxX.xxX.xx', snare: '....X.......X...', ride: 'x...x...x...x...', crash: 'X...............' },
    alt: { kick: 'X...X...X...X...', snare: '....X.......X...', closedHat: 'x.x.x.x.x.x.x.x.', crash: 'X.......x.......' },
    fill: { kick: 'X.x.x.x.xxxxxxxx', tomHigh: 'x.x.x.x.........', tomLow: '........x.x.x.x.', snare: '............XXXX' },
  },
  bass: 'R.RRR.RRR.RRR.RR',
  chords: 'X.mmX.mmX.mmX.mm',
  sounds: {
    bass: patch('Heavy Metal bass', { wave: 'sawtooth', octave: 0, filterEnv: 0.5, decay: 0.14, sustain: 0.65, release: 0.06, reverb: 0, volume: -9, cutoff: 950, drive: 0.6 }),
    chords: patch('Heavy Metal rhythm guitar', { wave: 'fatsawtooth', attack: 0.002, decay: 0.28, sustain: 0.72, release: 0.05, resonance: 2, filterEnv: 0.35, reverb: 0.1, volume: -16, cutoff: 3200, drive: 0.85, cabinet: 5500, pick: 0.8, spread: 14 }),
    lead: patch('Heavy Metal lead guitar', { wave: 'fatsawtooth', spread: 10, attack: 0.004, decay: 0.2, sustain: 0.82, release: 0.25, filterEnv: 0.45, glide: 0.03, volume: -17, cutoff: 3900, drive: 0.8, delay: 0.35, reverb: 0.35, chorus: 0.2 }),
    kit: kit({ kickPunch: 1, hatDecay: 0.04, kickPitch: 41, snareBrightness: 5200, drive: 0.15, room: 0.3 }),
  },
  tips: ['The gallop: da-da-DA, da-da-DA, all downstrokes if you can.', 'Harmonize the lead a third up for the twin-guitar sound.'],
}
