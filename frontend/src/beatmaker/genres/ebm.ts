import { kit, patch } from './patches.js'
import type { GenreDefinition } from './types'

/**
 * EBM / industrial: hard four-on-the-floor, metallic 16th hats, sequenced
 * acid bass. Patch parameters are hand-designed for the Tone.js synth,
 * inspired by LMMS community presets (TB-303-style acid bass, techno
 * kicks on lmms.io/lsp) — no third-party preset data is copied; see
 * tools/xpf-convert.py for importing .xpf presets as a starting point.
 */
export const ebm: GenreDefinition = {
  id: 'ebm',
  name: 'EBM',
  tagline: 'Industrial body music: hard kick, metallic hats, sequenced acid bass.',
  primary: true,
  bpm: { min: 130, max: 140, default: 136 },
  swing: 0,
  key: { root: 2, scale: 'minor' },
  progression: [1, 1, 6, 7],
  voicing: 'triad',
  drums: {
    main: {
      kick: 'X...X...X...X...',
      snare: '....X.......X...',
      clap: '....x.......x...',
      closedHat: 'xxxxxxxxxxxxxxxx',
      rim: '..x...x...x...x.',
    },
    alt: {
      kick: 'X...X...X..X....',
      snare: '....X.......X...',
      tomLow: '..x...x...x...x.',
      closedHat: 'x.x.x.x.x.x.x.x.',
    },
    fill: {
      kick: 'X...............',
      snare: 'x.x.x.x.x.x.xxXX',
      clap: '..............XX',
    },
  },
  bass: 'Rr8rRr5rRr8rRr7r',
  chords: 'X..x..x...x.....',
  sounds: {
    bass: patch('Acid sequence bass', { wave: 'sawtooth', octave: -1, cutoff: 700, resonance: 12, filterEnv: 3.5, filterDecay: 0.14, decay: 0.16, sustain: 0.3, release: 0.1, drive: 0.45, acid: 0.85, glide: 0.04, reverb: 0.08, volume: -8 }),
    chords: patch('Factory stab', { wave: 'square', attack: 0.003, decay: 0.18, sustain: 0.15, release: 0.12, cutoff: 1500, filterEnv: 1.2, drive: 0.3, reverb: 0.25, volume: -13 }),
    lead: patch('Industrial riff synth', { wave: 'sawtooth', cutoff: 2400, resonance: 4, filterEnv: 1.8, filterDecay: 0.18, decay: 0.25, sustain: 0.45, drive: 0.35, delay: 0.3, reverb: 0.3, volume: -12 }),
    kit: kit({ kickPitch: 36, kickDecay: 0.28, kickPunch: 0.85, snareTone: 0.5, snareDecay: 0.16, snareBrightness: 6500, hatDecay: 0.035, drive: 0.35, room: 0.22 }),
  },
  tips: [
    'Stay on the root. EBM bass lines sequence one note with octave and fifth jumps — the filter does the talking.',
    'Play short, shouted synth riffs on the right side. Long pretty lines kill the march.',
    'Beat B drops the hats to 8ths for the verse; come back to A for the stomp.',
  ],
}
