import { kit, patch } from './patches.js'
import type { GenreDefinition } from './types'

/** Death Metal: one of the ten metal kinds. Bass doubles the riff; solo style 'shred'. */
export const deathMetal: GenreDefinition = {
  id: 'metal-death',
  name: 'Death Metal',
  tagline: 'Blast beats, tremolo riffs, downtuned gut-punch.',
  primary: false,
  family: 'metal',
  tuning: { label: 'C# standard (3 down)', semitonesDown: 3 },
  amp: 'Scooped high-gain stack',
  bassDoublesRiff: true,
  soloStyle: 'shred',
  bpm: { min: 180, max: 240, default: 210 },
  swing: 0,
  key: { root: 1, scale: 'phrygian' },
  progression: [1, 2, 1, 6],
  voicing: 'power',
  drums: {
    main: { kick: 'x.x.x.x.x.x.x.x.', snare: 'x.x.x.x.x.x.x.x.', ride: 'x.x.x.x.x.x.x.x.', crash: 'X...............' },
    alt: { kick: 'xxxxxxxxxxxxxxxx', snare: '....X.......X...', closedHat: 'x.x.x.x.x.x.x.x.', crash: 'X.......x.......' },
    fill: { kick: 'xxxxxxxxxxxxxxxx', tomHigh: 'xx..xx..xx..xx..', tomLow: '..xx..xx..xx..xx', snare: '............XXXX' },
  },
  bass: 'RRRRRRRRRRRRRRRR',
  chords: 'mmmmmmmmmmmmmmmm',
  sounds: {
    bass: patch('Death Metal bass', { wave: 'sawtooth', octave: 0, filterEnv: 0.5, decay: 0.14, sustain: 0.65, release: 0.06, reverb: 0, volume: -9, cutoff: 700, drive: 0.75 }),
    chords: patch('Death Metal rhythm guitar', { wave: 'fatsawtooth', attack: 0.002, decay: 0.28, sustain: 0.72, release: 0.05, resonance: 2, filterEnv: 0.35, reverb: 0.1, volume: -16, cutoff: 2400, drive: 0.97, cabinet: 4200, pick: 0.7, spread: 16 }),
    lead: patch('Death Metal lead guitar', { wave: 'fatsawtooth', spread: 10, attack: 0.004, decay: 0.2, sustain: 0.82, release: 0.25, filterEnv: 0.45, glide: 0.03, volume: -17, cutoff: 3200, drive: 0.92, delay: 0.2, cabinet: 4800 }),
    kit: kit({ kickPunch: 1, hatDecay: 0.04, kickPitch: 36, kickDecay: 0.12, snareBrightness: 6500, drive: 0.25, room: 0.1 }),
  },
  tips: ['Beat A is a blast beat: kick and snare trading 16ths.', 'Tremolo-pick the riff — every 16th, no gaps.'],
}
