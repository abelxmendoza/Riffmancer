import { kit, patch } from './patches.js'
import type { GenreDefinition } from './types'

/** Nu Metal: one of the ten metal kinds. Bass doubles the riff; solo style 'melodic'. */
export const nuMetal: GenreDefinition = {
  id: 'metal-nu',
  name: 'Nu Metal',
  tagline: 'Bounce groove, downtuned one-finger riffs, hip-hop swing.',
  primary: false,
  family: 'metal',
  tuning: { label: 'Drop C# (3 down)', semitonesDown: 3 },
  amp: 'Rectifier-style scoop',
  bassDoublesRiff: true,
  soloStyle: 'melodic',
  bpm: { min: 90, max: 130, default: 110 },
  swing: 0,
  key: { root: 1, scale: 'phrygian' },
  progression: [1, 1, 7, 1],
  voicing: 'power',
  drums: {
    main: { kick: 'X.....x.X.......', snare: '....X.......X...', closedHat: 'x.x.x.x.x.x.x.x.', crash: 'X...............' },
    alt: { kick: 'X..x....X..x....', snare: '....X.......X...', closedHat: 'xxxxxxxxxxxxxxxx', crash: 'X.......x.......' },
    fill: { kick: 'X.....x.xxxxxxxx', tomHigh: 'x.x.x.x.........', tomLow: '........x.x.x.x.', snare: '............XXXX' },
  },
  bass: 'R.....r.R.......',
  chords: 'X.....m.X.......',
  sounds: {
    bass: patch('Nu Metal bass', { wave: 'sawtooth', octave: 0, filterEnv: 0.5, decay: 0.14, sustain: 0.65, release: 0.06, reverb: 0, volume: -9, cutoff: 750, drive: 0.68 }),
    chords: patch('Nu Metal rhythm guitar', { wave: 'fatsawtooth', attack: 0.002, decay: 0.28, sustain: 0.72, release: 0.05, resonance: 2, filterEnv: 0.35, reverb: 0.1, volume: -16, cutoff: 2200, drive: 0.9, cabinet: 4000, pick: 0.6, spread: 18 }),
    lead: patch('Nu Metal lead guitar', { wave: 'fatsawtooth', spread: 10, attack: 0.004, decay: 0.2, sustain: 0.82, release: 0.25, filterEnv: 0.45, glide: 0.03, volume: -17, cutoff: 3000, drive: 0.7, delay: 0.3, chorus: 0.3 }),
    kit: kit({ kickPunch: 1, hatDecay: 0.04, kickPitch: 36, kickDecay: 0.25, snareTone: 0.45, drive: 0.18, room: 0.25 }),
  },
  tips: ['Bounce: leave space, hit the downbeat like a trampoline.', 'One-finger power chords, all attitude.'],
}
