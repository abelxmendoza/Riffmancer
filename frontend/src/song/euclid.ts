import { DRUM_VOICES, type DrumVoice } from '../beatmaker/genres'

/**
 * Euclidean rhythms (Toussaint, "The Euclidean Algorithm Generates Traditional Musical Rhythms", 2005):
 * spread k hits as evenly as possible over n steps. E(3,8) is the tresillo under reggaeton and dancehall,
 * E(5,8) the cinquillo, E(5,16) a bossa-nova feel, E(4,16) four on the floor. Turning one number makes
 * a new groove that still sounds intentional, which is the point for people who don't know drum theory.
 */

/** True at each step that gets a hit. Always starts on a hit, then rotate shifts it later. */
export function euclid(hits: number, steps: number, rotate = 0): boolean[] {
  const n = Math.max(1, Math.round(steps))
  const k = Math.max(0, Math.min(n, Math.round(hits)))
  // Bjorklund's algorithm: pair hit groups with rest groups until one rest group is left.
  let groups: boolean[][] = Array.from({ length: k }, () => [true])
  let rests: boolean[][] = Array.from({ length: n - k }, () => [false])
  while (rests.length > 1 && groups.length > 0) {
    const pairs = Math.min(groups.length, rests.length)
    const joined = groups.slice(0, pairs).map((group, index) => [...group, ...rests[index]])
    rests = groups.length > pairs ? groups.slice(pairs) : rests.slice(pairs)
    groups = joined
  }
  const base = [...groups, ...rests].flat()
  const shift = ((Math.round(rotate) % n) + n) % n
  return base.map((_, index) => base[(index - shift + n) % n])
}

/** A 16-step drum line (X accent on the first hit of each cycle, x for the rest, . rest). */
export function euclidLine(hits: number, rotate = 0, cycle = 16): string {
  const length = [4, 8, 16].includes(cycle) ? cycle : 16
  const pattern = euclid(hits, length, rotate)
  const first = pattern.indexOf(true)
  const one = pattern.map((on, index) => (!on ? '.' : index === first ? 'X' : 'x')).join('')
  return one.repeat(16 / length)
}

export interface NamedRhythm {
  id: string
  name: string
  hits: number
  /** Steps per cycle: 8 repeats twice in a bar, 16 is once. */
  cycle: 8 | 16
  rotate: number
  voice: DrumVoice
  about: string
}

export const NAMED_RHYTHMS: NamedRhythm[] = [
  { id: 'tresillo', name: 'Tresillo', hits: 3, cycle: 8, rotate: 0, voice: 'kick', about: '3 over 8: the push under reggaeton, dancehall and a lot of post punk bass.' },
  { id: 'cinquillo', name: 'Cinquillo', hits: 5, cycle: 8, rotate: 0, voice: 'rim', about: '5 over 8: Cuban and Caribbean rim and cowbell line.' },
  { id: 'four', name: 'Four on the floor', hits: 4, cycle: 16, rotate: 0, voice: 'kick', about: '4 over 16: every beat. House, disco, EBM.' },
  { id: 'bossa', name: 'Bossa', hits: 5, cycle: 16, rotate: 0, voice: 'rim', about: '5 over 16: a lopsided, rolling feel.' },
  { id: 'gallop', name: 'Seven', hits: 7, cycle: 16, rotate: 0, voice: 'closedHat', about: '7 over 16: busy and off-balance. Samba and breakbeat hats.' },
  { id: 'offbeat', name: 'Offbeat hats', hits: 4, cycle: 16, rotate: 2, voice: 'openHat', about: '4 over 16 shifted half a beat: the upbeat hat in dance music.' },
]

const VOICE_WORDS: [RegExp, DrumVoice][] = [
  [/\bkicks?\b|\bbass drums?\b/, 'kick'],
  [/\bsnares?\b/, 'snare'],
  [/\bclaps?\b/, 'clap'],
  [/\brims?(shots?)?\b|\bcowbells?\b/, 'rim'],
  [/\bopen hats?\b|\bopen hi-?hats?\b/, 'openHat'],
  [/\b(closed )?hats?\b|\b(closed )?hi-?hats?\b/, 'closedHat'],
  [/\brides?\b/, 'ride'],
  [/\bcrash(es)?\b/, 'crash'],
  [/\blow toms?\b|\bfloor toms?\b/, 'tomLow'],
  [/\bhigh toms?\b|\btoms?\b/, 'tomHigh'],
]

const NUMBER_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13 }

export interface EuclidAsk { voice: DrumVoice; hits: number; rotate: number; cycle: 8 | 16; name?: string }

function voiceIn(text: string): DrumVoice | undefined {
  return VOICE_WORDS.find(([pattern]) => pattern.test(text))?.[1]
}

/**
 * "5 kicks spread evenly", "euclidean 7 on the hats", "tresillo kick", "shift the euclid snare by 2".
 * Returns nothing unless the request is clearly about spreading hits.
 */
export function parseEuclidAsk(text: string): EuclidAsk | undefined {
  const lower = text.toLowerCase()
  const named = NAMED_RHYTHMS.find((rhythm) => new RegExp(`\\b${rhythm.id === 'four' ? 'four on the floor' : rhythm.id === 'offbeat' ? 'off-?beat hats?' : rhythm.id}\\b`).test(lower))
  const shift = lower.match(/\b(?:shift(?:ed)?|rotate[d]?|move[d]?|offset)\b[^0-9]*(\d{1,2})/)
  const rotate = shift ? Number(shift[1]) : 0
  if (named) return { voice: voiceIn(lower) ?? named.voice, hits: named.hits, cycle: named.cycle, rotate: rotate || named.rotate, name: named.name }
  if (!/\beuclid(ean)?\b|\b(spread|space[ds]?)\b.*\b(even(ly)?|out)\b|\bevenly\b/.test(lower)) return undefined
  const voice = voiceIn(lower)
  const counted = shift ? lower.replace(shift[0], ' ') : lower
  const count = counted.match(/\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen)\b(?! ?(?:bpm|bars?))/)
  const hits = count ? (NUMBER_WORDS[count[1]] ?? Number(count[1])) : undefined
  if (!voice || hits === undefined || hits < 1 || hits > 16) return undefined
  return { voice, hits, rotate, cycle: 16 }
}

export const isDrumVoice = (value: unknown): value is DrumVoice => typeof value === 'string' && (DRUM_VOICES as readonly string[]).includes(value)
