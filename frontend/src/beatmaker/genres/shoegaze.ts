import { kit, patch } from './patches.js'
import type { GenreDefinition } from './types'

/**
 * Shoegaze: washed detuned guitar walls approximated by fat detuned
 * saws through chorus and long reverb, slow strum chords, buried vocal
 * (see the Studio preset). Hand-designed parameters, no samples.
 */
export const shoegaze: GenreDefinition = {
  id: 'shoegaze',
  name: 'Shoegaze',
  tagline: 'A wall of washed guitars and a voice buried in the middle of it.',
  primary: true,
  bpm: { min: 82, max: 108, default: 94 },
  swing: 0.04,
  key: { root: 4, scale: 'major' },
  progression: [1, 4, 6, 5],
  voicing: 'seventh',
  drums: {
    main: {
      kick: 'X.......x.......',
      snare: '....X.......X...',
      closedHat: 'x...x...x...x...',
      ride: '..x...x...x...x.',
    },
    alt: {
      kick: 'X.....x.X.......',
      snare: '....X.......X...',
      tomLow: 'x.......x.......',
      openHat: '..............x.',
    },
    fill: {
      kick: 'X.......x.......',
      snare: '....X.....x.x.xX',
      crash: 'X...............',
    },
  },
  bass: 'R---------------',
  // Slow strums: one wash per half bar, held into the next.
  chords: 'X-------x-------',
  sounds: {
    bass: patch('Submerged bass', { wave: 'triangle', octave: -1, cutoff: 700, resonance: 2, filterEnv: 0.8, attack: 0.02, decay: 0.8, sustain: 0.6, release: 0.5, chorus: 0.3, reverb: 0.35, volume: -8 }),
    chords: patch('Guitar wall wash', { wave: 'fatsawtooth', spread: 42, attack: 0.25, decay: 1.6, sustain: 0.7, release: 1.8, cutoff: 2400, filterEnv: 0.5, drive: 0.35, chorus: 0.85, delay: 0.35, reverb: 0.8, volume: -14 }),
    lead: patch('Buried glide lead', { wave: 'fatsawtooth', spread: 36, attack: 0.12, decay: 0.9, sustain: 0.55, release: 1.4, cutoff: 2200, filterEnv: 0.6, drive: 0.3, chorus: 0.8, delay: 0.45, reverb: 0.75, glide: 0.09, volume: -14 }),
    kit: kit({ kickPitch: 40, kickDecay: 0.34, kickPunch: 0.45, snareTone: 0.4, snareDecay: 0.32, snareBrightness: 4200, hatDecay: 0.06, drive: 0.1, room: 0.65 }),
  },
  tips: [
    'Chords change slowly and ring into each other. Do not fill the space — be the space.',
    'Bend into notes with the glide. Slightly out of tune is the correct tune.',
    'Vocals sit under the guitars, not on top. The buried preset is in Studio.',
  ],
}
