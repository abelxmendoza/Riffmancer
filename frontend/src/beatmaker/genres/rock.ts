import { kit, patch } from './patches.js'
import type { DrumPatternText, GenreDefinition, KitPatch, SynthPatch } from './types'

/**
 * Rock: the family card plus eight kinds. Like the metal kinds, each one plays written riffs on a
 * recorded guitar in its own tuning and amp (song/metalRiffs.ts RIFF_KINDS), the bass doubles the
 * riff, and the solo comes from beatmaker/solo.ts. The sounds below are the synth stand-ins the
 * Keys page and the synth panel use; songs swap them for recorded instruments.
 */

const ROCK_BEAT: DrumPatternText = { kick: 'X.....X.X.......', snare: '....X.......X...', closedHat: 'x.x.x.x.x.x.x.x.' }
const ROCK_RIDE: DrumPatternText = { kick: 'X.......X.X.....', snare: '....X.......X...', ride: 'x.x.x.x.x.x.x.x.', crash: 'X...............' }
const ROCK_FILL: DrumPatternText = { kick: 'X.......X.......', snare: '........xxXX....', tomHigh: '............xx..', tomLow: '..............XX' }

const rockSounds = (name: string, drive: number, cutoff: number, room: number): { bass: SynthPatch; chords: SynthPatch; lead: SynthPatch; kit: KitPatch } => ({
  bass: patch(`${name} bass`, { wave: 'triangle', octave: -1, attack: 0.003, decay: 0.3, sustain: 0.55, release: 0.12, cutoff: 1600, filterEnv: 1.4, drive: 0.25, reverb: 0.03, volume: -8 }),
  chords: patch(`${name} rhythm guitar`, { wave: 'fatsawtooth', spread: 14, attack: 0.003, decay: 0.3, sustain: 0.7, release: 0.12, cutoff, resonance: 1.5, filterEnv: 0.4, drive, reverb: 0.18, volume: -15 }),
  lead: patch(`${name} lead guitar`, { wave: 'sawtooth', attack: 0.004, decay: 0.25, sustain: 0.8, release: 0.3, cutoff: cutoff + 600, filterEnv: 0.4, glide: 0.04, drive: Math.min(0.9, drive + 0.1), delay: 0.25, reverb: 0.3, volume: -15 }),
  kit: kit({ kickPitch: 42, kickDecay: 0.3, kickPunch: 0.8, snareTone: 0.5, snareDecay: 0.2, snareBrightness: 4600, hatDecay: 0.05, drive: 0.05, room, set: 'acoustic' }),
})

interface RockKind {
  id: string
  name: string
  tagline: string
  tuning: { label: string; semitonesDown: number }
  amp: string
  bpm: GenreDefinition['bpm']
  swing?: number
  key: GenreDefinition['key']
  progression: number[]
  drums?: Partial<GenreDefinition['drums']>
  bass?: string
  chords?: string
  drive: number
  cutoff: number
  room?: number
  soloStyle?: GenreDefinition['soloStyle']
  tips: string[]
}

const rockKind = (kind: RockKind): GenreDefinition => ({
  id: kind.id,
  name: kind.name,
  tagline: kind.tagline,
  primary: false,
  family: 'rock',
  tuning: kind.tuning,
  amp: kind.amp,
  bassDoublesRiff: true,
  soloStyle: kind.soloStyle ?? 'blues',
  bpm: kind.bpm,
  swing: kind.swing ?? 0,
  key: kind.key,
  progression: kind.progression,
  voicing: 'power',
  drums: { main: ROCK_BEAT, alt: ROCK_RIDE, fill: ROCK_FILL, ...kind.drums },
  bass: kind.bass ?? 'R.R.R.R.R.R.R.R.',
  chords: kind.chords ?? 'X-x-X-x-X-x-X-x-',
  sounds: rockSounds(kind.name, kind.drive, kind.cutoff, kind.room ?? 0.3),
  tips: kind.tips,
})

const E_STANDARD = { label: 'E standard', semitonesDown: 0 }

export const classicRock = rockKind({
  id: 'rock-classic', name: 'Classic Rock', tagline: 'Boogie riffs, big open chords, a bluesy solo.',
  tuning: E_STANDARD, amp: 'Warm British amp', bpm: { min: 110, max: 145, default: 126 },
  key: { root: 9, scale: 'mixolydian' }, progression: [1, 7, 4, 1], drive: 0.55, cutoff: 3600,
  tips: ['The boogie: root and fifth, then root and sixth, back and forth.', 'Let the open chords ring between the riffs.'],
})

export const hardRock = rockKind({
  id: 'rock-hard', name: 'Hard Rock', tagline: 'Loud straight eighths, stomping power chords, arena choruses.',
  tuning: E_STANDARD, amp: 'Cranked British stack', bpm: { min: 112, max: 145, default: 126 },
  key: { root: 4, scale: 'mixolydian' }, progression: [1, 4, 7, 1], drive: 0.7, cutoff: 3400,
  drums: { main: { kick: 'X.......X.X.....', snare: '....X.......X...', closedHat: 'x.x.x.x.x.x.x.x.' } },
  chords: 'X.x.x.x.X.x.x.x.',
  tips: ['Straight eighths on the low string, all downstrokes.', 'Leave a gap before the chorus hits.'],
})

export const bluesRock = rockKind({
  id: 'rock-blues', name: 'Blues Rock', tagline: 'Twelve-bar shuffle, boogie riffs, crying bends.',
  tuning: E_STANDARD, amp: 'Small tube amp on the edge', bpm: { min: 84, max: 130, default: 104 }, swing: 0.32,
  key: { root: 4, scale: 'minor' }, progression: [1, 1, 1, 1, 4, 4, 1, 1, 5, 4, 1, 5], drive: 0.4, cutoff: 3200,
  drums: { main: { kick: 'X.......X.X.....', snare: '....X.......X...', ride: 'x.x.x.x.x.x.x.x.' } },
  tips: ['Twelve bars: four on the one, two on the four, two on the one, then five, four, one, five.', 'Bend the fourth up to the fifth and hold it.'],
})

export const grunge = rockKind({
  id: 'rock-grunge', name: 'Grunge', tagline: 'Drop D, quiet verses, loud fuzzy choruses.',
  tuning: { label: 'Drop D', semitonesDown: 0 }, amp: 'Fuzz into a dirty amp', bpm: { min: 96, max: 135, default: 116 },
  key: { root: 2, scale: 'minor' }, progression: [1, 3, 4, 1], drive: 0.75, cutoff: 3000,
  drums: { main: { kick: 'X.....X...X.....', snare: '....X.......X...', closedHat: 'x.x.x.x.x.x.x.x.' } },
  tips: ['Keep the verse small so the chorus hits like a wall.', 'Drop D: one finger across the low three strings makes a power chord.'],
})

export const stonerRock = rockKind({
  id: 'rock-stoner', name: 'Stoner Rock', tagline: 'Slow fuzz riffs, desert swing, huge low end.',
  tuning: { label: 'D standard', semitonesDown: 2 }, amp: 'Fuzz pedal into a bass amp', bpm: { min: 76, max: 112, default: 92 }, swing: 0.12,
  key: { root: 2, scale: 'minor' }, progression: [1, 1, 7, 6], drive: 0.85, cutoff: 2600, room: 0.4,
  drums: { main: { kick: 'X.......X.....X.', snare: '....X.......X...', ride: 'x.x.x.x.x.x.x.x.' } },
  tips: ['Play behind the beat and let the fuzz sustain.', 'Repeat the riff until it hypnotises.'],
})

export const altRock = rockKind({
  id: 'rock-alt', name: 'Alt Rock', tagline: 'Ringing chords, driving eighths, a chorus that lifts.',
  tuning: E_STANDARD, amp: 'Crunchy combo', bpm: { min: 118, max: 156, default: 136 },
  key: { root: 7, scale: 'major' }, progression: [1, 5, 6, 4], drive: 0.45, cutoff: 3800,
  drums: { main: { kick: 'X...X...X...X...', snare: '....X.......X...', closedHat: 'x.x.x.x.x.x.x.x.' } },
  chords: 'X-x-x-x-X-x-x-x-',
  tips: ['Strum eighths and let the top strings ring.', 'Lift the chorus with the ride and open chords.'],
})

export const garageRock = rockKind({
  id: 'rock-garage', name: 'Garage Rock', tagline: 'Fast, raw, trashy and fun.',
  tuning: E_STANDARD, amp: 'Overdriven little amp', bpm: { min: 140, max: 180, default: 158 },
  key: { root: 4, scale: 'mixolydian' }, progression: [1, 4, 1, 5], drive: 0.5, cutoff: 4200, room: 0.4,
  drums: { main: { kick: 'X...X...X...X...', snare: '....X.......X...', openHat: 'x.x.x.x.x.x.x.x.' } },
  tips: ['Three chords and a lot of attitude.', 'Hit the open hi-hat on every eighth.'],
})

export const southernRock = rockKind({
  id: 'rock-southern', name: 'Southern Rock', tagline: 'Swaggering riffs, major-key licks, twin guitars.',
  tuning: E_STANDARD, amp: 'Clean-ish American amp, pushed', bpm: { min: 96, max: 132, default: 112 }, swing: 0.14,
  key: { root: 7, scale: 'mixolydian' }, progression: [1, 7, 4, 1], drive: 0.45, cutoff: 3800,
  tips: ['Mix the major and minor pentatonic in the licks.', 'Lean back on the snare.'],
})

/** The rock family card. Plays like classic rock; Next moves through the kinds. */
export const rock: GenreDefinition = {
  ...classicRock,
  id: 'rock',
  name: 'Rock',
  tagline: 'Real guitars: riffs, open chords and solos, from classic to grunge.',
  primary: true,
}

export const ROCK_KIND_LIST: GenreDefinition[] = [classicRock, hardRock, bluesRock, grunge, stonerRock, altRock, garageRock, southernRock]

/**
 * Acoustic: a strummed (or fingerpicked) acoustic guitar band. Not a riff kind: the chords part is
 * an acoustic guitar that strums its chords down and up like a person (song/player.ts).
 */
export const acoustic: GenreDefinition = {
  id: 'acoustic',
  name: 'Acoustic',
  tagline: 'Strummed acoustic guitar, upright bass, brushed drums.',
  primary: false,
  family: 'rock',
  bpm: { min: 70, max: 140, default: 96 },
  swing: 0,
  key: { root: 7, scale: 'major' },
  progression: [1, 5, 6, 4],
  voicing: 'triad',
  drums: {
    main: { kick: 'X.......X.......', rim: '....x.......x...', closedHat: '..x...x...x...x.' },
    alt: { kick: 'X.....x.X.......', snare: '....x.......x...', closedHat: 'x.x.x.x.x.x.x.x.' },
    fill: { kick: 'X.......X.......', snare: '........x.x.xxxx' },
  },
  bass: 'R-----5-R-------',
  // Down, down-up, up-down-up: the strum almost every song uses.
  chords: 'X---X-x---x-X-x-',
  sounds: {
    bass: patch('Acoustic upright bass', { sample: 'acoustic_bass', wave: 'sine', octave: -1, attack: 0.01, decay: 0.5, sustain: 0.4, release: 0.2, cutoff: 1400, filterEnv: 0.6, reverb: 0.1, volume: -7 }),
    chords: patch('Strummed acoustic guitar', { sample: 'acoustic_guitar_steel', wave: 'triangle', attack: 0.002, decay: 0.8, sustain: 0.3, release: 0.4, cutoff: 6000, filterEnv: 0.6, filterDecay: 0.2, compress: 0.35, reverb: 0.22, volume: -5 }),
    lead: patch('Fingerpicked acoustic lead', { sample: 'acoustic_guitar_nylon', wave: 'triangle', attack: 0.002, decay: 0.7, sustain: 0.25, release: 0.5, cutoff: 5000, filterEnv: 0.6, reverb: 0.3, volume: -11 }),
    kit: kit({ kickPitch: 45, kickDecay: 0.25, kickPunch: 0.4, snareTone: 0.6, snareDecay: 0.14, snareBrightness: 3400, hatDecay: 0.04, room: 0.35, volume: -9, set: 'acoustic' }),
  },
  tips: ['Down, down-up, up-down-up: keep your hand moving even when it misses the strings.', 'Say "fingerpick it" for a picked pattern instead of a strum.'],
}
