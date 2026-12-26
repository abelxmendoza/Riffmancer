import { kit, patch } from './patches.js'
import type { DrumPatternText, GenreDefinition } from './types'

/**
 * Five more metal kinds next to the first ten: melodic death, deathcore, grindcore, sludge and
 * industrial. Their riffs, tunings and amps live in song/metalRiffs.ts like the others.
 */

interface MoreKind {
  id: string
  name: string
  tagline: string
  tuning: { label: string; semitonesDown: number }
  amp: string
  soloStyle: NonNullable<GenreDefinition['soloStyle']>
  bpm: GenreDefinition['bpm']
  swing?: number
  key: GenreDefinition['key']
  progression: number[]
  main: DrumPatternText
  alt: DrumPatternText
  bass: string
  chords: string
  drive: number
  cutoff: number
  room: number
  tips: string[]
}

const FILL: DrumPatternText = { kick: 'xxxxxxxxxxxxxxxx', tomHigh: 'x.x.x.x.........', tomLow: '........x.x.x.x.', snare: '............XXXX' }

const moreKind = (kind: MoreKind): GenreDefinition => ({
  id: kind.id,
  name: kind.name,
  tagline: kind.tagline,
  primary: false,
  family: 'metal',
  tuning: kind.tuning,
  amp: kind.amp,
  bassDoublesRiff: true,
  soloStyle: kind.soloStyle,
  bpm: kind.bpm,
  swing: kind.swing ?? 0,
  key: kind.key,
  progression: kind.progression,
  voicing: 'power',
  drums: { main: kind.main, alt: kind.alt, fill: FILL },
  bass: kind.bass,
  chords: kind.chords,
  sounds: {
    bass: patch(`${kind.name} bass`, { wave: 'sawtooth', octave: 0, filterEnv: 0.5, decay: 0.14, sustain: 0.65, release: 0.06, reverb: 0, volume: -9, cutoff: 800, drive: 0.7 }),
    chords: patch(`${kind.name} rhythm guitar`, { wave: 'fatsawtooth', spread: 15, attack: 0.002, decay: 0.28, sustain: 0.72, release: 0.05, resonance: 2, filterEnv: 0.35, reverb: kind.room, volume: -16, cutoff: kind.cutoff, drive: kind.drive, cabinet: 4800, pick: 0.75 }),
    lead: patch(`${kind.name} lead guitar`, { wave: 'fatsawtooth', spread: 10, attack: 0.004, decay: 0.2, sustain: 0.82, release: 0.25, filterEnv: 0.45, glide: 0.03, volume: -17, cutoff: kind.cutoff + 700, drive: kind.drive, delay: 0.3, reverb: 0.3 }),
    kit: kit({ kickPunch: 1, hatDecay: 0.04, kickPitch: 40, kickDecay: 0.14, snareBrightness: 5600, drive: 0.15, room: kind.room }),
  },
  tips: kind.tips,
})

export const melodicDeath = moreKind({
  id: 'metal-melodeath', name: 'Melodic Death', tagline: 'Harmonised guitar melodies over gallops and double kick.',
  tuning: { label: 'D standard (2 down)', semitonesDown: 2 }, amp: 'Swedish high-gain', soloStyle: 'melodic',
  bpm: { min: 140, max: 200, default: 168 }, key: { root: 2, scale: 'minor' }, progression: [1, 6, 7, 5],
  main: { kick: 'xxxxxxxxxxxxxxxx', snare: '....X.......X...', ride: 'x.x.x.x.x.x.x.x.' },
  alt: { kick: 'X.xxX.xxX.xxX.xx', snare: '....X.......X...', closedHat: 'x.x.x.x.x.x.x.x.' },
  bass: 'RRRRRRRRRRRRRRRR', chords: 'X.mmX.mmX.mmX.mm', drive: 0.9, cutoff: 3000, room: 0.2,
  tips: ['The riff IS the melody: single notes on the higher strings over a chugging low string.', 'Double the melody a third up for that twin-guitar sound.'],
})

export const deathcore = moreKind({
  id: 'metal-deathcore', name: 'Deathcore', tagline: 'Blast beats, then the heaviest breakdowns in the room.',
  tuning: { label: 'Drop B (5 down)', semitonesDown: 5 }, amp: 'Modern tight high-gain', soloStyle: 'shred',
  bpm: { min: 120, max: 220, default: 150 }, key: { root: 11, scale: 'phrygian' }, progression: [1, 2, 1, 5],
  main: { kick: 'x.x.x.x.x.x.x.x.', snare: '.x.x.x.x.x.x.x.x', ride: 'x.x.x.x.x.x.x.x.' },
  alt: { kick: 'X.....X.X.......', snare: '........X.......', crash: 'X.......X.......' },
  bass: 'R..R..R.R.....R.', chords: 'm..m..m.X-----m.', drive: 0.95, cutoff: 2600, room: 0.15,
  tips: ['Breakdown: the kick plays exactly with the chugs.', 'Leave silence between chugs. The gaps are what hit.'],
})

export const grindcore = moreKind({
  id: 'metal-grind', name: 'Grindcore', tagline: 'Short, chaotic, nonstop blasts.',
  tuning: { label: 'Drop B (5 down)', semitonesDown: 5 }, amp: 'Buzzsaw distortion', soloStyle: 'tremolo',
  bpm: { min: 200, max: 260, default: 230 }, key: { root: 11, scale: 'phrygian' }, progression: [1, 2, 6, 1],
  main: { kick: 'x.x.x.x.x.x.x.x.', snare: 'x.x.x.x.x.x.x.x.', crash: 'X...x...x...x...' },
  alt: { kick: 'X.x.X.x.X.x.X.x.', snare: '..X...X...X...X.', closedHat: 'x.x.x.x.x.x.x.x.' },
  bass: 'RRRRRRRRRRRRRRRR', chords: 'XXXXXXXXXXXXXXXX', drive: 1, cutoff: 2400, room: 0.1,
  tips: ['Songs can be under a minute. Get in, blast, get out.', 'Switch between blast and a punk beat to keep it moving.'],
})

export const sludge = moreKind({
  id: 'metal-sludge', name: 'Sludge', tagline: 'Slow, swung, filthy fuzz with hardcore attitude.',
  tuning: { label: 'Drop C (4 down)', semitonesDown: 4 }, amp: 'Fuzz into a cranked bass amp', soloStyle: 'doom',
  bpm: { min: 60, max: 100, default: 76 }, swing: 0.2, key: { root: 0, scale: 'minor' }, progression: [1, 1, 6, 7],
  main: { kick: 'X.......X.x.....', snare: '....X.......X...', crash: 'x.......x.......' },
  alt: { kick: 'X..X....X.......', snare: '....X.......X...', ride: 'x...x...x...x...' },
  bass: 'R-------R-R-----', chords: 'X-------X-x-----', drive: 0.95, cutoff: 2200, room: 0.4,
  tips: ['Let the chords feed back before the next hit.', 'Swing it, slowly.'],
})

export const industrialMetal = moreKind({
  id: 'metal-industrial', name: 'Industrial Metal', tagline: 'Machine-tight chugs, stomping kick, synths and noise.',
  tuning: { label: 'Drop D (2 down)', semitonesDown: 2 }, amp: 'Tight, gated high-gain', soloStyle: 'djent',
  bpm: { min: 100, max: 140, default: 120 }, key: { root: 2, scale: 'phrygian' }, progression: [1, 1, 2, 1],
  main: { kick: 'X...X...X...X...', snare: '....X.......X...', closedHat: 'x.x.x.x.x.x.x.x.' },
  alt: { kick: 'X.X.X...X.X.X...', snare: '....X.......X...', closedHat: 'xxxxxxxxxxxxxxxx' },
  bass: 'R.R.R.R.R.R.R.R.', chords: 'm.m.X...m.m.X...', drive: 0.9, cutoff: 3000, room: 0.12,
  tips: ['Lock every chug to the kick, like a machine.', 'Put a synth line on top of the guitars in the chorus.'],
})

export const MORE_METAL_KINDS: GenreDefinition[] = [melodicDeath, deathcore, grindcore, sludge, industrialMetal]
