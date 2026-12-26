import { kit, patch } from './patches.js'
import type { GenreDefinition } from './types'

/**
 * Phonk: Memphis halftime drums, rolling hats, 808 sub bass, and a
 * cowbell carrying the melody. Hand-designed parameters; the cowbell is
 * a short square-wave patch (two detuned partials approximated by chorus
 * + fast decay), the 808 a long-decay sine. No samples, nothing copied.
 */
export const phonk: GenreDefinition = {
  id: 'phonk',
  name: 'Phonk',
  tagline: 'Memphis drift: halftime drums, cowbell melody, 808s that swallow the room.',
  primary: true,
  bpm: { min: 128, max: 150, default: 140 },
  swing: 0.06,
  key: { root: 3, scale: 'minor' },
  progression: [1, 1, 6, 7],
  voicing: 'triad',
  drums: {
    main: {
      kick: 'X.....x...X.....',
      snare: '........X.......',
      closedHat: 'x.xxx.xxx.xxx.xx',
      openHat: '..............x.',
    },
    alt: {
      kick: 'X..x....x.X.....',
      snare: '........X...x...',
      closedHat: 'xxxxxxxxxxxxxxxx',
      rim: '..x...x...x...x.',
    },
    fill: {
      kick: 'X.....x.........',
      snare: '........X.x.x.xX',
      closedHat: 'x.xxx.xxx.xxxxxx',
    },
  },
  // 808: long root hits that ring under the halftime snare.
  bass: 'R-------r---R---',
  // The cowbell rhythm: syncopated stabs the lead patch answers.
  chords: 'X..x..x...x.x...',
  sounds: {
    bass: patch('808 drift sub', { wave: 'sine', octave: -1, cutoff: 300, resonance: 2, filterEnv: 1.2, filterDecay: 0.08, attack: 0.002, decay: 1.4, sustain: 0.55, release: 0.4, drive: 0.18, volume: -5 }),
    chords: patch('Memphis cowbell', { wave: 'square', octave: 1, cutoff: 5200, resonance: 6, filterEnv: 0.4, attack: 0.001, decay: 0.22, sustain: 0.05, release: 0.12, chorus: 0.35, delay: 0.18, reverb: 0.22, volume: -14 }),
    lead: patch('Phonk cowbell lead', { wave: 'square', octave: 1, cutoff: 6000, resonance: 7, filterEnv: 0.5, attack: 0.001, decay: 0.3, sustain: 0.08, release: 0.15, chorus: 0.4, delay: 0.3, reverb: 0.3, glide: 0.01, volume: -12 }),
    kit: kit({ kickPitch: 36, kickDecay: 0.5, kickPunch: 0.8, snareTone: 0.55, snareDecay: 0.18, snareBrightness: 6000, hatDecay: 0.03, drive: 0.3, room: 0.25 }),
  },
  tips: [
    'Halftime: the snare lands once, on beat 3. Everything else rolls around it.',
    'The cowbell is the melody. Play short, minor, and repetitive — three notes is a hook.',
    'Let the 808 ring. Short bass notes kill the drift.',
  ],
}
