import { kit, patch } from './patches.js'
import type { GenreDefinition } from './types'
import { variationLibrary } from './variations.js'

export const postPunk: GenreDefinition = {
  id: 'post-punk',
  name: 'Post Punk',
  tagline: 'Driving drums, melodic bass up front, cold chorus guitars.',
  primary: true,
  bpm: { min: 110, max: 175, default: 142 },
  swing: 0,
  key: { root: 4, scale: 'minor' },
  progression: [1, 6, 3, 7],
  voicing: 'triad',
  drums: {
    main: {
      kick: 'X.......X.x.....',
      snare: '....X.......X...',
      closedHat: 'x.x.x.x.x.x.x.x.',
      crash: '................',
    },
    alt: {
      kick: 'X...X...X...X...',
      snare: '....X.......X...',
      tomLow: 'x.x.x.x.x.x.x.x.',
      closedHat: '..x...x...x...x.',
    },
    fill: {
      kick: 'X...............',
      snare: 'x.x.x.x.....xxXX',
      tomHigh: '........x.x.....',
      tomLow: '..........x.x...',
    },
  },
  bass: 'R.r.8.r.5.r.8.5.',
  chords: 'X-------x-------',
  variations: variationLibrary({
    progressions: [
      { id: 'cold-descent', label: 'Cold descent', degrees: [1, 6, 3, 7] },
      { id: 'urgent-turn', label: 'Urgent turn', degrees: [1, 4, 6, 5] },
    ],
    drums: [
      { id: 'motorik-drive', label: 'Motorik drive', pattern: { kick: 'X.......X.x.....', snare: '....X.......X...', closedHat: 'x.x.x.x.x.x.x.x.' } },
      { id: 'floor-tom-march', label: 'Floor-tom march', pattern: { kick: 'X...X...X...X...', snare: '....X.......X...', tomLow: 'x.x.x.x.x.x.x.x.', closedHat: '..x...x...x...x.' } },
    ],
    bass: [
      { id: 'melodic-pulse', label: 'Melodic pulse', pattern: 'R.r.8.r.5.r.8.5.' },
      { id: 'octave-descent', label: 'Octave descent', pattern: 'R...5...8...5...' },
    ],
    riffs: [
      { id: 'cold-hook', label: 'Cold hook', pattern: '1---3---5---8---' },
      { id: 'angular-answer', label: 'Angular answer', pattern: '5.6.5.3.1...3...' },
    ],
    chords: [
      { id: 'open-wash', label: 'Open wash', pattern: 'X-------x-------' },
      { id: 'urgent-stabs', label: 'Urgent stabs', pattern: 'X...x...X...x...' },
    ],
  }),
  sounds: {
    // Picked bass guitar played up the neck, carrying the melody: bright, chorused, with a blended overdrive so the low end stays solid.
    bass: patch('Post punk bass', { sample: 'electric_bass_pick', wave: 'sawtooth', octave: 0, attack: 0.003, decay: 0.35, sustain: 0.55, release: 0.15, cutoff: 2600, filterEnv: 1.8, filterDecay: 0.1, drive: 0.35, driveType: 'overdrive', driveTone: 0.7, driveMix: 0.55, chorus: 0.45, delay: 0.12, reverb: 0.12, volume: -7 }),
    chords: patch('Cold chorus guitar', { wave: 'fattriangle', spread: 18, attack: 0.004, decay: 0.8, sustain: 0.35, release: 0.6, cutoff: 3200, filterEnv: 0.8, chorus: 0.85, delay: 0.3, reverb: 0.4, volume: -14 }),
    lead: patch('Cold wave synth', { wave: 'square', cutoff: 2600, filterEnv: 0.6, decay: 0.3, sustain: 0.5, chorus: 0.5, delay: 0.35, reverb: 0.4, volume: -14 }),
    riff: patch('Chiming chorus riff', { wave: 'fattriangle', spread: 12, attack: 0.004, decay: 0.35, sustain: 0.35, release: 0.35, cutoff: 3000, chorus: 0.55, delay: 0.18, reverb: 0.22, volume: -18 }),
    kit: kit({ kickPitch: 34, kickDecay: 0.35, snareTone: 0.35, snareDecay: 0.2, snareBrightness: 3500, hatDecay: 0.04, room: 0.35 }),
  },
  tips: [
    'Let the bass carry the melody: play high notes on the right side of the keyboard over a held chord.',
    'Switch to beat B for the pounding floor-tom groove.',
    'Keep it cold: minor chords on degrees 1, 6, 3 and 7 are the classic sound.',
  ],
}
