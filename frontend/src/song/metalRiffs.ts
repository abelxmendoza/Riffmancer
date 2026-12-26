import type { DrumPatternText, GenreDefinition, SynthPatch } from '../beatmaker/genres'
import { kit, patch } from '../beatmaker/genres/patches.js'
import { AMPS, guitarPatch, type AmpId } from './guitar.js'
import { pick, type Random } from './random.js'
import type { Section, SectionKind, SongSpec } from './spec'

/**
 * Real metal guitars for the ten metal kinds (beatmaker/genres). Metal is riffs, not chords: a
 * recorded distorted guitar plays a riff on the low open string of the kind's tuning (palm-muted
 * chugs, single notes, power chords), the bass doubles it, and the drums follow it. Each kind has
 * its own riffs, grooves, tuning and amp. The guitar solo comes from beatmaker/solo.ts.
 *
 * A riff is one character per 16th note (16 or 32 per riff), counted from the bar's chord root
 * on the low string:
 *   `m` palm-muted chug on the root, `M` an accented one
 *   `0`–`9`, `a`–`c` a single picked note that many semitones up (1 is the evil half step)
 *   `P Q R S T U V W` a ringing power chord on 0, 1, 3, 5, 6, 7, 8 or 10 semitones up
 *   (lowercase `p`…`w` is the same chord played softer), `-` holds, `.` rests
 *   `Y` root and sixth, `Z` root and flat seventh: the two-note boogie shapes (`y`, `z` softer)
 *   `O` the bar's full open chord, strummed down (`o` softer, strummed up)
 */

export const RIFF_PATTERN = /^([mM0-9abcPQRSTUVWpqrstuvwYZyzOo.-]{16}){1,4}$/

const POWER_OFFSETS: Record<string, number> = { p: 0, q: 1, r: 3, s: 5, t: 6, u: 7, v: 8, w: 10 }

export interface RiffHit {
  /** Semitones above the riff root. */
  offset: number
  power: boolean
  muted: boolean
  accent: boolean
  /** 16th notes it rings for. */
  steps: number
  /** A two-note boogie shape: semitones from the root to the top note. */
  dyad?: number
  /** The whole chord of the bar, strummed (placed on the neck by song/player.ts). */
  chord?: 'down' | 'up'
}

/** What the riff plays on one step, or undefined for a rest or a held note. */
export function riffHit(riff: string, step: number): RiffHit | undefined {
  const index = step % riff.length
  const char = riff[index]
  if (char === '.' || char === '-' || char === undefined) return undefined
  let steps = 1
  while (riff[(index + steps) % riff.length] === '-' && steps < riff.length) steps += 1
  if (char === 'm' || char === 'M') return { offset: 0, power: false, muted: true, accent: char === 'M', steps: 1 }
  if (char === 'Y' || char === 'y' || char === 'Z' || char === 'z') return { offset: 0, power: false, muted: false, accent: char === 'Y' || char === 'Z', steps, dyad: char.toLowerCase() === 'y' ? 9 : 10 }
  if (char === 'O' || char === 'o') return { offset: 0, power: false, muted: false, accent: char === 'O', steps, chord: char === 'O' ? 'down' : 'up' }
  const lower = char.toLowerCase()
  if (lower in POWER_OFFSETS && !/[0-9]/.test(char)) return { offset: POWER_OFFSETS[lower], power: true, muted: false, accent: char !== lower, steps }
  const offset = parseInt(char, 16)
  return { offset, power: false, muted: false, accent: false, steps }
}

/** Where the riff sits: the lowest note with the chord root's pitch class on the low string. */
export function riffRoot(chordRootPc: number, lowString: number): number {
  return lowString + ((((chordRootPc - lowString) % 12) + 12) % 12)
}

/** The notes for one riff hit (a power chord is root, fifth and octave). */
export function riffNotes(hit: RiffHit, root: number): number[] {
  const note = root + hit.offset
  if (hit.dyad) return [note, note + hit.dyad]
  return hit.power || hit.chord ? [note, note + 7, note + 12] : [note]
}

const SKANK: DrumPatternText = { kick: 'X.x.X.x.X.x.X.x.', snare: '..X...X...X...X.', closedHat: 'x.x.x.x.x.x.x.x.' }
const SKANK_CRASH: DrumPatternText = { kick: 'X.x.X.x.X.x.X.x.', snare: '..X...X...X...X.', crash: 'X.x.x.x.x.x.x.x.' }
const DOUBLE_KICK: DrumPatternText = { kick: 'xxxxxxxxxxxxxxxx', snare: '....X.......X...', ride: 'x.x.x.x.x.x.x.x.' }
const DOUBLE_KICK_CRASH: DrumPatternText = { kick: 'xxxxxxxxxxxxxxxx', snare: '....X.......X...', crash: 'X...x...x...x...' }
const BLAST: DrumPatternText = { kick: 'x.x.x.x.x.x.x.x.', snare: '.x.x.x.x.x.x.x.x', ride: 'x.x.x.x.x.x.x.x.' }
const HAMMER_BLAST: DrumPatternText = { kick: 'x.x.x.x.x.x.x.x.', snare: 'x.x.x.x.x.x.x.x.', crash: 'X...x...x...x...' }
const GALLOP: DrumPatternText = { kick: 'X.xxX.xxX.xxX.xx', snare: '....X.......X...', ride: 'x...x...x...x...' }
const GALLOP_CRASH: DrumPatternText = { kick: 'X.xxX.xxX.xxX.xx', snare: '....X.......X...', crash: 'X...x...x...x...' }
const HALF_TIME: DrumPatternText = { kick: 'X.......X.x.....', snare: '........X.......', crash: 'X.......X.......' }
const MOSH: DrumPatternText = { kick: 'X.....X.X.......', snare: '....X.......X...', crash: 'X.......X.......' }


interface RiffKind {
  /** song/guitar.ts tuning id (matches the kind's tuning label). */
  tuning: string
  amp: AmpId
  drums: { verse: DrumPatternText[]; chorus: DrumPatternText[]; breakdown: DrumPatternText[] }
  riffs: { verse: string[]; chorus: string[]; breakdown: string[] }
  /** The kick follows the riff's accents (djent everywhere, metalcore and nu metal breakdowns). */
  lockKick?: 'breakdown' | 'all'
  /** The band around the guitar: metal (picked, distorted bass, tight kit) or rock (round bass, roomier kit). */
  band?: 'metal' | 'rock'
  /** Extra reverb on the guitar and room on the drums. */
  roomy?: boolean
}

export const RIFF_KINDS: Record<string, RiffKind> = {
  'metal-thrash': {
    tuning: 'standard', amp: 'high-gain',
    drums: { verse: [SKANK, DOUBLE_KICK], chorus: [SKANK_CRASH, DOUBLE_KICK_CRASH], breakdown: [MOSH] },
    riffs: {
      verse: ['mmmm3mmmmmmm5m6m', 'mmQmmmmmmmRmmSmm', 'm.mmm.mmP-Q-m.mm', 'mm5mm6mm5mm3mm1m', 'mmmmmmmmP.Q.R.Q.mmmmmmmmT.S.R.Q.'],
      chorus: ['P---Q---R---P---', 'P.P.P.P.Q.Q.S.S.', 'P-------T---S---'],
      breakdown: ['M.....M.M...Q...', 'M..M..P-----Q---'],
    },
  },
  'metal-death': {
    tuning: 'c-sharp-standard', amp: 'high-gain',
    drums: { verse: [BLAST, DOUBLE_KICK], chorus: [HAMMER_BLAST, DOUBLE_KICK_CRASH], breakdown: [{ kick: 'X..X..X.X..X....', snare: '........X.......', crash: 'X.......X.......' }] },
    riffs: {
      verse: ['0000111133336666', 'mmmm0000mmmm1111', '00001111000033330000111100006666', '0000666655553333'],
      chorus: ['PPPPPPPPQQQQQQQQ', 'PPPPRRRRQQQQTTTT', 'PPPPPPPPTTTTSSSS'],
      breakdown: ['M..M..M.M..Q-...', 'M-..M-..Q---P---'],
    },
  },
  'metal-black': {
    tuning: 'standard', amp: 'high-gain',
    drums: { verse: [BLAST], chorus: [{ kick: BLAST.kick, snare: BLAST.snare, crash: 'X...x...x...x...' }], breakdown: [{ kick: 'X...X...X...X...', snare: '....X.......X...', ride: 'x.x.x.x.x.x.x.x.' }] },
    riffs: {
      verse: ['PPPPPPPPVVVVVVVV', 'PPPPPPPPUUUUUUUURRRRRRRRSSSSSSSS', 'PPPPRRRRVVVVUUUU'],
      chorus: ['VVVVVVVVWWWWWWWWPPPPPPPPPPPPPPPP', 'PPPPRRRRSSSSUUUU', 'PPPPPPPPWWWWWWWW'],
      breakdown: ['P-------V-------', 'P---R---S---U---'],
    },
  },
  'metal-doom': {
    tuning: 'c-standard', amp: 'doom',
    drums: {
      verse: [{ kick: 'X.......X.x.....', snare: '........X.......', ride: 'x...x...x...x...' }, { kick: 'X...........X...', snare: '........X.......', closedHat: 'x.x.x.x.x.x.x.x.' }],
      chorus: [HALF_TIME, { kick: 'X.....x.X.x.....', snare: '........X.......', crash: 'X...x...x...x...' }],
      breakdown: [{ kick: 'X...............', snare: '........X.......', crash: 'X...............' }],
    },
    riffs: {
      verse: ['P-------V---U---', 'P-----R-S-----T-', 'P-------------Q-', 'P-------0-3-5-6-'],
      chorus: ['P---------------V-------U-------', 'P-------R-------S-------T-------', 'P-------W-------'],
      breakdown: ['P---------------', 'P-------------Q-'],
    },
  },
  'metal-metalcore': {
    tuning: 'drop-c', amp: 'high-gain', lockKick: 'breakdown',
    drums: {
      verse: [SKANK_CRASH, DOUBLE_KICK],
      chorus: [{ kick: 'X...X.x.X...X.x.', snare: '....X.......X...', crash: 'X...x...x...x...' }],
      breakdown: [{ snare: '........X.......', crash: 'X...X...X...X...' }],
    },
    riffs: {
      verse: ['mmm.mm.mPmm.mm.m', 'mmmmmmmm3-5-6-5-', 'mm.mm.mmmm.mm.mmP-------Q-------'],
      chorus: ['P-------U-------R-------S-------', 'P---R---S---U---', 'P-------V-------W-------U-------'],
      breakdown: ['M..M..M...M..M..', 'M...M..M..M.M...', 'M.M...M.M...Q---'],
    },
  },
  'metal-djent': {
    tuning: 'seven-drop-a', amp: 'djent', lockKick: 'all',
    drums: {
      verse: [{ snare: '....X.......X...', ride: 'x.x.x.x.x.x.x.x.' }, { snare: '....X.......X...', closedHat: 'x.x.x.x.x.x.x.x.' }],
      chorus: [{ kick: 'X.......X.x.....', snare: '........X.......', crash: 'X...X...X...X...' }],
      breakdown: [{ snare: '........X.......', crash: 'X.......X.......' }],
    },
    riffs: {
      verse: ['M..M.M..M..M.M..', 'M.M..M.M..M.M..M', 'M..MM..M.MM..M.M', 'M..M..M..M..M.M.M..M..M..M..Q-R-'],
      chorus: ['P---------------U-------R-------', 'P-----------V---', 'P-------------------------------'],
      breakdown: ['M..M..M..M..M..M', 'M...M..M..M.MM..'],
    },
  },
  'metal-nu': {
    tuning: 'drop-c-sharp', amp: 'high-gain', lockKick: 'breakdown',
    drums: {
      verse: [{ kick: 'X......xX.x.....', snare: '....X.......X...', closedHat: 'x.x.x.x.x.x.x.x.' }, { kick: 'X.x.....X.x...x.', snare: '....X.......X...', closedHat: 'x.x.x.x.x.x.x.x.' }],
      chorus: [{ kick: 'X.x.....X.x...x.', snare: '....X.......X...', crash: 'X...x...x...x...' }],
      breakdown: [{ kick: 'X..X..X.........', snare: '........X.......', crash: 'X...............' }],
    },
    riffs: {
      verse: ['M.....M.QM....R.', 'M..M..Q.M..M..1.', 'M-..M-..Q-..M...'],
      chorus: ['P-------Q-------', 'P---------Q-R---'],
      breakdown: ['M..M..M.Q-------'],
    },
  },
  'metal-groove': {
    tuning: 'drop-d', amp: 'high-gain',
    drums: {
      verse: [{ kick: 'X.xX..x.X.xX..x.', snare: '....X.......X...', closedHat: 'x.x.x.x.x.x.x.x.' }],
      chorus: [{ kick: 'X.x.X.x.X.x.X.x.', snare: '....X.......X...', crash: 'X...x...x...x...' }],
      breakdown: [{ kick: 'XxxxXxxx........', snare: '....X.......X...', crash: 'X.......X.......' }],
    },
    riffs: {
      verse: ['M.mM..m.P.mM..Q.', 'm0m3m0m5m0m6m5m3', 'M.mm3.mm5.mm6-5-'],
      chorus: ['P---R---S-T-S---', 'P-----P-R---S---'],
      breakdown: ['MmmmMmmm....Q-R-'],
    },
  },
  'metal-heavy': {
    tuning: 'standard', amp: 'rock',
    drums: { verse: [GALLOP], chorus: [GALLOP_CRASH], breakdown: [{ kick: 'X.......X.x.....', snare: '....X.......X...', closedHat: 'x.x.x.x.x.x.x.x.' }] },
    riffs: {
      verse: ['M.mmM.mmM.mmM.mm', 'M.mmM.mmR.RRS.SS', 'M.mmM.mmW.wwV.vv'],
      chorus: ['P-------W---V---', 'P---V---W---P---'],
      breakdown: ['P-----P-R---S---'],
    },
  },
  'metal-power': {
    tuning: 'standard', amp: 'high-gain',
    drums: { verse: [DOUBLE_KICK], chorus: [DOUBLE_KICK_CRASH], breakdown: [{ kick: 'X.......X.x.....', snare: '....X.......X...', crash: 'X.......X.......' }] },
    riffs: {
      verse: ['M.mmM.mmM.mmM.mm', 'mmmmmmmmmmmmmmmm'],
      chorus: ['P-------P-------', 'P---P---P---P---'],
      breakdown: ['P-----P-P-----P-'],
    },
  },
}

// ---------- Five more metal kinds ----------

Object.assign(RIFF_KINDS, {
  'metal-melodeath': {
    tuning: 'd-standard', amp: 'high-gain',
    drums: { verse: [DOUBLE_KICK, GALLOP], chorus: [DOUBLE_KICK_CRASH, GALLOP_CRASH], breakdown: [HALF_TIME] },
    riffs: {
      // The riff is the melody: single notes climbing over the chugging low string.
      verse: ['m7m8mamcm8m7m5m3', 'm3m5m7m5m3m2m0m2', 'mcmamcm8m7m8m5m7', 'm7m8mamcmamcm8mamcmam8m7m5m3m5m7'],
      chorus: ['P---V---W---U---', 'P-------R---S---', '7-5-3-5-7-8-a---'],
      breakdown: ['M..M..M.P-------', 'P---V---W-------'],
    },
  },
  'metal-deathcore': {
    tuning: 'drop-b', amp: 'djent', lockKick: 'breakdown',
    drums: { verse: [BLAST, DOUBLE_KICK], chorus: [HAMMER_BLAST, DOUBLE_KICK_CRASH], breakdown: [{ snare: '........X.......', crash: 'X.......X.......' }] },
    riffs: {
      verse: ['0000111100006666', 'mmmm1111mmmm6666', 'M.M.M.M.Q-------'],
      chorus: ['PPPPPPPPQQQQTTTT', 'P-------Q-------'],
      breakdown: ['M.....M...M.....', 'M..M......M..M..', 'M.......M..M....', 'M...M...........Q-------M--M----'],
    },
  },
  'metal-grind': {
    tuning: 'drop-b', amp: 'high-gain',
    drums: { verse: [HAMMER_BLAST, BLAST], chorus: [SKANK_CRASH], breakdown: [MOSH] },
    riffs: {
      verse: ['PPPPQQQQTTTTSSSS', 'PPPPPPPPQQQQQQQQ', '0000111166665555'],
      chorus: ['P.P.P.P.Q.Q.T.T.', 'P.P.Q.Q.P.P.T.T.'],
      breakdown: ['M...M...P-------', 'M.M.M...Q---P---'],
    },
  },
  'metal-sludge': {
    tuning: 'drop-c', amp: 'doom', roomy: true,
    drums: {
      verse: [{ kick: 'X.......X.x.....', snare: '....X.......X...', crash: 'x.......x.......' }, { kick: 'X..X....X.......', snare: '....X.......X...', ride: 'x...x...x...x...' }],
      chorus: [{ kick: 'X...X...X...X...', snare: '....X.......X...', crash: 'X...x...x...x...' }],
      breakdown: [{ kick: 'X...............', snare: '........X.......', crash: 'X...............' }],
    },
    riffs: {
      verse: ['P-----P-3-0---Q-', 'P-------3-5-6-5-', 'P---Q---P---R-S-'],
      chorus: ['P-------W-------V-------T-------', 'P-------T-------'],
      breakdown: ['P---------------', 'P-------------Q-'],
    },
  },
  'metal-industrial': {
    tuning: 'drop-d', amp: 'djent', lockKick: 'all',
    drums: {
      verse: [{ snare: '....X.......X...', closedHat: 'x.x.x.x.x.x.x.x.' }, { snare: '....X.......X...', closedHat: 'xxxxxxxxxxxxxxxx' }],
      chorus: [{ kick: 'X...X...X...X...', snare: '....X.......X...', crash: 'X...x...x...x...' }],
      breakdown: [{ snare: '........X.......', crash: 'X.......X.......' }],
    },
    riffs: {
      verse: ['M.M.P...M.M.P...', 'M.MM.M.MP---M.M.', 'M...M.M.M...Q---'],
      chorus: ['P-------Q-------', 'P---P---Q---P---'],
      breakdown: ['M.M.M.M.M.M.Q---', 'M...M...M.M.M...'],
    },
  },
} satisfies Record<string, RiffKind>)

// ---------- Rock ----------

const ROCK_BEAT: DrumPatternText = { kick: 'X.....X.X.......', snare: '....X.......X...', closedHat: 'x.x.x.x.x.x.x.x.' }
const ROCK_BEAT_B: DrumPatternText = { kick: 'X.......X.X.....', snare: '....X.......X...', closedHat: 'x.x.x.x.x.x.x.x.' }
const ROCK_OPEN: DrumPatternText = { kick: 'X.....X.X.......', snare: '....X.......X...', openHat: 'x.x.x.x.x.x.x.x.', crash: 'X...............' }
const ROCK_RIDE: DrumPatternText = { kick: 'X.......X.X.....', snare: '....X.......X...', ride: 'x.x.x.x.x.x.x.x.', crash: 'X...............' }
const FOUR_FLOOR: DrumPatternText = { kick: 'X...X...X...X...', snare: '....X.......X...', closedHat: 'x.x.x.x.x.x.x.x.' }
const FOUR_FLOOR_OPEN: DrumPatternText = { kick: 'X...X...X...X...', snare: '....X.......X...', openHat: 'x.x.x.x.x.x.x.x.', crash: 'X...............' }
const TOM_GROOVE: DrumPatternText = { kick: 'X.....X...X.....', snare: '....X.......X...', tomLow: 'x.x.x.x.x.x.x.x.' }
const ROCK_HALF: DrumPatternText = { kick: 'X.......X.......', snare: '........X.......', ride: 'x...x...x...x...', crash: 'X...............' }
const ROCK_STOP: DrumPatternText = { kick: 'X.......X.......', snare: '........X.......', crash: 'X.......X.......' }
const SHUFFLE: DrumPatternText = { kick: 'X.......X.X.....', snare: '....X.......X...', ride: 'x.x.x.x.x.x.x.x.' }
const SHUFFLE_HAT: DrumPatternText = { kick: 'X.....X.X.......', snare: '....X.......X...', closedHat: 'x.x.x.x.x.x.x.x.' }

Object.assign(RIFF_KINDS, {
  'rock-classic': {
    tuning: 'standard', amp: 'rock', band: 'rock',
    drums: { verse: [ROCK_BEAT, ROCK_BEAT_B], chorus: [ROCK_OPEN, ROCK_RIDE], breakdown: [ROCK_HALF] },
    riffs: {
      verse: ['P-Y-P-Y-P-Y-P-Y-', 'P-P-Y-Y-P-P-Z-Y-', 'P-----3-5-P---0-', 'O---O-o-O---O-o-', 'P-Y-P-Y-P-Y-Z-Y-P-Y-P-Y-0-3-5-7-'],
      chorus: ['O-------O---O-o-', 'O---o-o-O---o-o-', 'P-------S---U---'],
      breakdown: ['P-------........', 'O---------------', 'P--P--P-P-------'],
    },
  },
  'rock-hard': {
    tuning: 'standard', amp: 'rock', band: 'rock',
    drums: { verse: [ROCK_BEAT_B, ROCK_BEAT], chorus: [ROCK_RIDE, ROCK_OPEN], breakdown: [ROCK_STOP] },
    riffs: {
      verse: ['P.P.P.P.P.P.P.P.', 'P---..P.P-..W-S-', 'm.m.m.m.P---m.m.', 'P-..P-..W-S-P---'],
      chorus: ['O-------O-o-O---', 'P-------W---S---', 'P---W---S---P---'],
      breakdown: ['P.......P.P.....', 'P-------........'],
    },
  },
  'rock-blues': {
    tuning: 'standard', amp: 'crunch', band: 'rock',
    drums: { verse: [SHUFFLE, SHUFFLE_HAT], chorus: [SHUFFLE, ROCK_RIDE], breakdown: [ROCK_STOP] },
    riffs: {
      verse: ['P-Y-P-Y-P-Y-P-Y-', 'P-Y-P-Z-P-Y-P-Y-', 'P-Y-P-Y-0-3-5-6-'],
      chorus: ['P-Y-P-Y-P-Y-P-Y-', 'O-----o-O-------', 'P-Z-P-Y-P-Z-P-Y-'],
      breakdown: ['P---------------', 'P-----------3-5-'],
    },
  },
  'rock-grunge': {
    tuning: 'drop-d', amp: 'fuzz', band: 'rock',
    drums: { verse: [{ kick: 'X.....X...X.....', snare: '....X.......X...', closedHat: 'x.x.x.x.x.x.x.x.' }, TOM_GROOVE], chorus: [ROCK_OPEN, { kick: 'X.....X.X.X.....', snare: '....X.......X...', crash: 'x.x.x.x.x.x.x.x.' }], breakdown: [ROCK_HALF] },
    riffs: {
      // Quiet single-note verses, then the wall in the chorus.
      verse: ['0---3---5-------', '0-0-3---0-0-5---', '0---------3-5---'],
      chorus: ['P---R---S---Q---', 'P-------S-------', 'P-P-..R-R-..S-T-'],
      breakdown: ['M..M..M.P-------', 'P---------------'],
    },
  },
  'rock-stoner': {
    tuning: 'd-standard', amp: 'fuzz', band: 'rock', roomy: true,
    drums: { verse: [{ kick: 'X.......X.....X.', snare: '....X.......X...', ride: 'x.x.x.x.x.x.x.x.' }, SHUFFLE_HAT], chorus: [ROCK_OPEN, ROCK_RIDE], breakdown: [ROCK_HALF] },
    riffs: {
      verse: ['P---3-0-5-3-0---', 'P-----P-R-S-T-S-', 'P-P-3-0-P-P-5-6-'],
      chorus: ['P-------W---V---', 'P-------R---S---'],
      breakdown: ['P-------P-------', 'P---------------'],
    },
  },
  'rock-alt': {
    tuning: 'standard', amp: 'crunch', band: 'rock',
    drums: { verse: [FOUR_FLOOR, ROCK_BEAT], chorus: [FOUR_FLOOR_OPEN, ROCK_RIDE], breakdown: [ROCK_HALF] },
    riffs: {
      verse: ['O---o-o-O---o-o-', '0-7-c-7-0-7-c-7-', 'P-P-P-P-P-P-P-P-'],
      chorus: ['O-------O---O-o-', 'O-o-O-o-O-o-O-o-', 'P-------P---P---'],
      breakdown: ['O---------------', '0-7-c-7-0-7-c-7-'],
    },
  },
  'rock-garage': {
    tuning: 'standard', amp: 'crunch', band: 'rock', roomy: true,
    drums: { verse: [FOUR_FLOOR_OPEN, ROCK_BEAT], chorus: [FOUR_FLOOR_OPEN], breakdown: [ROCK_STOP] },
    riffs: {
      verse: ['P.P.P.P.P.P.P.P.', 'O-o-O-o-O-o-O-o-', 'P-P-W-W-S-S-P-P-'],
      chorus: ['O-------O-------', 'P---P---W---S---'],
      breakdown: ['P...P...P...P...', 'P-------........'],
    },
  },
  'rock-southern': {
    tuning: 'standard', amp: 'rock', band: 'rock',
    drums: { verse: [SHUFFLE_HAT, ROCK_BEAT], chorus: [ROCK_RIDE, ROCK_OPEN], breakdown: [ROCK_HALF] },
    riffs: {
      verse: ['O---o-o-O-------', 'P-Y-P-Z-P-Y-P-Y-', '0-0-3-4-7-7-9-7-'],
      chorus: ['O-------O---O---', 'O---o-o-O---o-o-'],
      breakdown: ['O-------P-------', 'P---------------'],
    },
  },
} satisfies Record<string, RiffKind>)

// Plain "metal" plays like heavy metal, plain "rock" like classic rock.
RIFF_KINDS.metal = RIFF_KINDS['metal-heavy']
RIFF_KINDS.rock = RIFF_KINDS['rock-classic']

export const riffKindFor = (genre: GenreDefinition): RiffKind | undefined => RIFF_KINDS[genre.id]

// ---------- Sounds ----------

/** The guitar solo on a recorded guitar, in the colour of the kind's solo style. */
const LEAD_SOUNDS = {
  shred: patch('Shred guitar', { sample: 'distortion_guitar', wave: 'sawtooth', attack: 0.002, decay: 0.3, sustain: 0.85, release: 0.25, cutoff: 4200, resonance: 1.5, filterEnv: 0.4, drive: 0.85, driveType: 'distortion', driveTone: 0.6, compress: 0.6, delay: 0.22, delayTone: 0.5, reverb: 0.28, glide: 0.02, volume: -12, cab: true, ampTight: 160 }),
  clean: patch('Clean lead guitar', { sample: 'electric_guitar_clean', wave: 'triangle', attack: 0.003, decay: 0.4, sustain: 0.7, release: 0.5, cutoff: 5200, drive: 0.05, chorus: 0.35, delay: 0.45, delayTone: 0.55, reverb: 0.55, volume: -13, cab: true }),
  blues: patch('Blues lead guitar', { sample: 'overdriven_guitar', wave: 'sawtooth', attack: 0.003, decay: 0.4, sustain: 0.8, release: 0.35, cutoff: 3800, resonance: 1.2, filterEnv: 0.4, drive: 0.55, driveType: 'overdrive', driveTone: 0.55, compress: 0.5, delay: 0.2, delayTone: 0.45, reverb: 0.3, glide: 0.04, volume: -12, cab: true, ampTight: 100 }),
  fuzz: patch('Fuzz lead guitar', { sample: 'overdriven_guitar', wave: 'sawtooth', attack: 0.004, decay: 0.4, sustain: 0.85, release: 0.4, cutoff: 3400, drive: 0.8, driveType: 'fuzz', driveTone: 0.4, delay: 0.3, delayTone: 0.4, reverb: 0.45, glide: 0.05, volume: -13, cab: true }),
} satisfies Record<string, SynthPatch>

export function leadGuitarFor(genre: GenreDefinition): SynthPatch {
  if (genre.soloStyle === 'blues') return genre.id === 'rock-stoner' || genre.id === 'rock-grunge' ? LEAD_SOUNDS.fuzz : LEAD_SOUNDS.blues
  if (genre.soloStyle === 'djent') return LEAD_SOUNDS.clean
  if (genre.soloStyle === 'doom' || genre.soloStyle === 'tremolo') return LEAD_SOUNDS.fuzz
  return LEAD_SOUNDS.shred
}

const ROCK_BASS = patch('Rock bass', { sample: 'electric_bass_finger', wave: 'triangle', octave: 0, attack: 0.003, decay: 0.35, sustain: 0.55, release: 0.12, cutoff: 1900, filterEnv: 1.2, filterDecay: 0.1, drive: 0.25, driveType: 'overdrive', driveTone: 0.5, driveMix: 0.5, compress: 0.6, reverb: 0.03, volume: -7 })
const METAL_BASS = patch('Metal bass', { sample: 'electric_bass_pick', wave: 'triangle', octave: 0, attack: 0.002, decay: 0.25, sustain: 0.6, release: 0.08, cutoff: 2400, filterEnv: 1.2, filterDecay: 0.08, drive: 0.55, driveType: 'distortion', driveTone: 0.55, driveMix: 0.5, compress: 0.7, reverb: 0.02, volume: -7 })

function rhythmGuitar(base: SynthPatch, amp: AmpId, roomy: boolean): SynthPatch {
  const chosen = AMPS.find((option) => option.id === amp) ?? AMPS[0]
  const guitar = guitarPatch(base, chosen)
  // Djent chugs are short single low notes (less energy per hit), doom's fuzz is a wall: even them out.
  const volume = amp === 'djent' ? -5 : amp === 'doom' ? -21 : amp === 'rock' ? -19 : amp === 'crunch' ? -17 : amp === 'fuzz' ? -19 : -11
  return { ...guitar, release: 0.06, compress: 0.5, volume, reverb: roomy ? Math.max(guitar.reverb, 0.35) : guitar.reverb }
}

// ---------- Putting it together ----------

/** The kick plays wherever the riff hits hard (accents and power chords). */
export function kickFromRiff(riff: string): string {
  return riff.slice(0, 16).split('').map((char) => (/[MPQRSTUVWYZO]/.test(char) ? 'X' : /[pqrstuvwyzo0-9abc]/.test(char) ? 'x' : '.')).join('')
}

type Picked<T> = { verse: T; chorus: T; breakdown: T }

function sectionRiff(kind: RiffKind, section: SectionKind, random: Random, picked: Picked<string>): string {
  if (section === 'chorus' || section === 'solo' || section === 'drop') return picked.chorus
  if (section === 'breakdown' || section === 'break') return picked.breakdown
  if (section === 'intro') return random() < 0.5 ? picked.chorus : picked.verse
  if (section === 'outro') return 'P---------------'
  if (section === 'bridge') return pick(random, kind.riffs.breakdown)
  return picked.verse
}

function sectionDrums(kind: RiffKind, section: SectionKind, riff: string, picked: Picked<DrumPatternText>): DrumPatternText {
  let drums: DrumPatternText
  if (section === 'chorus' || section === 'solo' || section === 'drop') drums = picked.chorus
  else if (section === 'breakdown' || section === 'break' || section === 'bridge') drums = picked.breakdown
  else if (section === 'intro') drums = { kick: 'X.......X.......', crash: 'X.......X.......' }
  else if (section === 'outro') drums = { kick: 'X...............', crash: 'X...............' }
  else drums = picked.verse
  const edge = section === 'intro' || section === 'outro'
  const lock = kind.lockKick === 'all' ? !edge && section !== 'chorus' && section !== 'solo' : kind.lockKick === 'breakdown' && (section === 'breakdown' || section === 'break')
  if (lock || (!drums.kick && !edge)) drums = { ...drums, kick: kickFromRiff(riff) }
  const clean: DrumPatternText = {}
  for (const [voice, line] of Object.entries(drums)) if (line && /[Xxo]/.test(line)) clean[voice as keyof DrumPatternText] = line
  return clean
}

/**
 * Puts a metal song on real guitars: riffs per section on a recorded distorted guitar through the
 * kind's amp and tuning, the bass doubling them, drums for the kind, and the solo on a recorded
 * lead guitar. Choruses leave room for the vocal (no lead); the solo section keeps its solo.
 */
export function withRealGuitars(song: SongSpec, genre: GenreDefinition, random: Random): SongSpec {
  const kind = riffKindFor(genre)
  if (!kind) return song
  const picked = { verse: pick(random, kind.riffs.verse), chorus: pick(random, kind.riffs.chorus), breakdown: pick(random, kind.riffs.breakdown) }
  const grooves = { verse: pick(random, kind.drums.verse), chorus: pick(random, kind.drums.chorus), breakdown: pick(random, kind.drums.breakdown) }
  const sections: Section[] = song.sections.map((section) => {
    const riff = sectionRiff(kind, section.kind, random, picked)
    return {
      ...section,
      progression: section.kind === 'intro' || section.kind === 'outro' ? [1] : section.progression,
      drums: sectionDrums(kind, section.kind, riff, grooves),
      riff,
      parts: { ...section.parts, chords: true, lead: section.kind === 'solo' },
      fill: section.kind !== 'outro' && section.kind !== 'intro' && section.bars >= 4,
    }
  })
  const roomy = kind.roomy || genre.id === 'metal-black' || genre.id === 'metal-doom'
  const rock = kind.band === 'rock'
  const drums = rock
    ? kit({ kickPitch: 42, kickDecay: 0.28, kickPunch: 0.8, snareTone: 0.55, snareDecay: 0.22, snareBrightness: 4400, hatDecay: 0.05, drive: 0.05, room: roomy ? 0.45 : 0.3, volume: -4, set: 'acoustic' })
    : kit({ kickPitch: 44, kickDecay: 0.16, kickPunch: 1, snareTone: 0.5, snareDecay: 0.16, snareBrightness: 5200, hatDecay: 0.04, drive: 0.1, room: roomy ? 0.35 : 0.15, volume: -4, set: 'acoustic' })
  return {
    ...song,
    sections,
    sounds: { bass: rock ? ROCK_BASS : METAL_BASS, chords: { ...rhythmGuitar(song.sounds.chords, kind.amp, roomy), name: `${genre.name} guitar` }, lead: leadGuitarFor(genre) },
    kit: drums,
    guitar: { tuning: kind.tuning, amp: kind.amp },
  }
}
