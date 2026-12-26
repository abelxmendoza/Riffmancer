import { kit, patch } from './patches.js'
import type { GenreDefinition } from './types'

/** Black Metal: one of the ten metal kinds. Bass doubles the riff; solo style 'tremolo'. */
export const blackMetal: GenreDefinition = {
  id: 'metal-black',
  name: 'Black Metal',
  tagline: 'Tremolo walls, blast beats, cold reverb frost.',
  primary: false,
  family: 'metal',
  tuning: { label: 'E standard, thin and cold', semitonesDown: 0 },
  amp: 'Small amp, cranked, lots of room',
  bassDoublesRiff: true,
  soloStyle: 'tremolo',
  bpm: { min: 160, max: 220, default: 190 },
  swing: 0,
  key: { root: 9, scale: 'minor' },
  progression: [1, 6, 3, 7],
  voicing: 'power',
  drums: {
    main: { kick: 'x.x.x.x.x.x.x.x.', snare: 'x.x.x.x.x.x.x.x.', ride: 'xxxxxxxxxxxxxxxx', crash: 'X...............' },
    alt: { kick: 'X...X...X...X...', snare: '....X.......X...', closedHat: 'xxxxxxxxxxxxxxxx', crash: 'X.......x.......' },
    fill: { kick: 'x.x.x.x.x.x.x.x.', tomHigh: 'x...x...x...x...', tomLow: '..x...x...x...x.', snare: '............XXXX' },
  },
  bass: 'R---R---R---R---',
  chords: 'X---X---X---X---',
  sounds: {
    bass: patch('Black Metal bass', { wave: 'sawtooth', octave: 0, filterEnv: 0.5, decay: 0.14, sustain: 0.65, release: 0.06, volume: -9, cutoff: 600, drive: 0.5, reverb: 0.3 }),
    chords: patch('Black Metal rhythm guitar', { wave: 'fatsawtooth', attack: 0.002, decay: 0.28, release: 0.05, resonance: 2, filterEnv: 0.35, volume: -16, cutoff: 3800, drive: 0.8, cabinet: 6500, reverb: 0.45, spread: 22, sustain: 0.9 }),
    lead: patch('Black Metal lead guitar', { wave: 'fatsawtooth', spread: 10, attack: 0.004, decay: 0.2, sustain: 0.82, release: 0.25, filterEnv: 0.45, glide: 0.03, volume: -17, cutoff: 4200, drive: 0.75, reverb: 0.55, delay: 0.3 }),
    kit: kit({ kickPunch: 1, hatDecay: 0.04, kickPitch: 44, snareDecay: 0.1, snareBrightness: 7000, drive: 0.1, room: 0.5 }),
  },
  tips: ['The riff is a wall, not a chug: tremolo-pick whole chords.', 'Minor key, lots of reverb, no palm muting. Cold is the point.'],
}
