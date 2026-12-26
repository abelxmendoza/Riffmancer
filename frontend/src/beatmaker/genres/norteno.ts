import { kit, patch } from './patches.js'
import type { GenreDefinition } from './types'

/**
 * Norteño sketch: synthesized only, no samples. Bajo sexto approximated
 * by a bright pluck patch strumming offbeats, tuba by a round low sine/
 * triangle playing oom-pah root-fifth, accordion lead as a chorused
 * square. The 16-step grid carries a polka 2/4 feel: two big beats per
 * bar, tuba on the beat, bajo sexto chopping between.
 */
export const norteno: GenreDefinition = {
  id: 'norteno',
  name: 'Norteño',
  tagline: 'Polka heart: tuba oom-pah, bajo sexto chop, accordion lines. Synthesized sketch.',
  primary: true,
  bpm: { min: 104, max: 132, default: 120 },
  swing: 0,
  key: { root: 7, scale: 'major' },
  progression: [1, 5, 1, 4],
  voicing: 'triad',
  drums: {
    main: {
      kick: 'X.......X.......',
      snare: '....x.......x...',
      closedHat: '..x...x...x...x.',
    },
    alt: {
      kick: 'X...x...X...x...',
      snare: '....x..x....x...',
      rim: '..x...x...x...x.',
      closedHat: 'x.x.x.x.x.x.x.x.',
    },
    fill: {
      kick: 'X.......X.......',
      snare: '....x.......x.xX',
      tomHigh: '............x...',
    },
  },
  // Tuba oom-pah: root on the beat, fifth answering.
  bass: 'R---5---R---5---',
  // Bajo sexto chop on the offbeats between tuba notes.
  chords: '..x...x...x...x.',
  sounds: {
    bass: patch('Tuba oom-pah', { wave: 'triangle', octave: -1, cutoff: 650, resonance: 1.5, filterEnv: 0.7, filterDecay: 0.1, attack: 0.01, decay: 0.35, sustain: 0.5, release: 0.15, volume: -7 }),
    chords: patch('Bajo sexto pluck', { wave: 'triangle', cutoff: 3400, resonance: 3, filterEnv: 1.6, filterDecay: 0.09, attack: 0.002, decay: 0.28, sustain: 0.08, release: 0.12, chorus: 0.25, reverb: 0.18, volume: -13 }),
    lead: patch('Accordion squeeze', { wave: 'square', cutoff: 2600, resonance: 2, filterEnv: 0.5, attack: 0.03, decay: 0.4, sustain: 0.65, release: 0.18, chorus: 0.55, delay: 0.12, reverb: 0.28, volume: -13 }),
    kit: kit({ kickPitch: 42, kickDecay: 0.24, kickPunch: 0.5, snareTone: 0.6, snareDecay: 0.14, snareBrightness: 7000, hatDecay: 0.035, drive: 0.05, room: 0.2 }),
  },
  tips: [
    'Two beats per bar: tuba says oom, bajo sexto says pah. Keep the chop short.',
    'Accordion lines love thirds and sixths over the I-V bounce. Play like you are smiling.',
    'This is a synthesized sketch of the feel, not the real instruments — the rhythm is the point.',
  ],
}
