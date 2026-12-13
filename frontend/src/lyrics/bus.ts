/**
 * Lyrics requests from anywhere ("rhymes for fire", "help with my lyrics", "karaoke") go to the
 * Studio's lyrics panel; held until the Studio opens.
 */
import { INSPIRATION_REQUEST, parseInspirationAsk, type InspirationAsk } from './inspiration'

export const LYRICS_REQUEST_BASE = /\b(lyrics?|lyric sheet|rhymes? (for|with)|what rhymes|karaoke|sing along|metaphors? for|similes? for|imagery|songwrit\w*|write (a |my )?(verse|hook|bars)|syllables?|stress(es)? (check|marks?)|check (my |the )?(stress(es)?|prosody)|my stresses|prosody|(rhyme|rhyming) (types?|kinds?)|(types?|kinds?) of rhymes?|(kind|type) of rhyme|(do|does)\b.*\brhymes?)\b/

/** Anything for the Lyrics panel, including lyric inspiration from other artists. */
export const LYRICS_REQUEST = { test: (text: string) => LYRICS_REQUEST_BASE.test(text) || INSPIRATION_REQUEST.test(text) }

type Handler = (text: string) => void
let handler: Handler | undefined
let pending: string | undefined

export function dispatchLyrics(text: string) {
  if (handler) handler(text)
  else pending = text
}

export function registerLyricsHandler(next: Handler): () => void {
  handler = next
  if (pending !== undefined) {
    const text = pending
    pending = undefined
    setTimeout(() => next(text), 0)
  }
  return () => { if (handler === next) handler = undefined }
}

/** What a lyrics request asks for. */
export type LyricsAsk =
  | { kind: 'rhymes'; word: string }
  | { kind: 'pair'; a: string; b: string }
  | { kind: 'rhymeTypes' }
  | { kind: 'stress' }
  | { kind: 'inspire'; ask: InspirationAsk }
  | { kind: 'karaoke' }
  | { kind: 'beat' }
  | { kind: 'metaphor'; feeling: string }
  | { kind: 'coach'; question: string }

export function parseLyricsAsk(text: string): LyricsAsk {
  const lower = text.toLowerCase().trim()
  if (INSPIRATION_REQUEST.test(lower)) {
    const ask = parseInspirationAsk(text)
    if (ask) return { kind: 'inspire', ask }
  }
  const pair = lower.match(/\b(?:do(?:es)?|is)\s+["“']?([a-z']+)["”']?\s+(?:and|&|with)\s+["“']?([a-z']+)["”']?\s+(?:rhyme|a rhyme)/) ?? lower.match(/(?:kind|type) of rhyme (?:is|are)\s+["“']?([a-z']+)["”']?\s+(?:and|&|with)\s+["“']?([a-z']+)/)
  if (pair) return { kind: 'pair', a: pair[1], b: pair[2] }
  if (/(rhyme|rhyming) (types?|kinds?)|(types?|kinds?) of rhymes?/.test(lower)) return { kind: 'rhymeTypes' }
  if (/stress(es)? (check|marks?)|check (my |the )?(stress(es)?|prosody)|my stresses|prosody|stress(es|ed)? .*\b(beat|right|land)/.test(lower)) return { kind: 'stress' }
  const rhyme = lower.match(/(?:rhymes? (?:for|with)|what rhymes with|rhyme)\s+["“']?([a-z']+)/)
  if (rhyme) return { kind: 'rhymes', word: rhyme[1] }
  if (/\b(for|to|over|on|fit|match(es)?)\s+(this|the|my)\s+(beat|instrumental|track|riddim)\b|based (off|on) the (beat|instrumental)/.test(lower)) return { kind: 'beat' }
  if (/\bkaraoke\b|sing along|lyrics on screen|follow the lyrics/.test(lower)) return { kind: 'karaoke' }
  const metaphor = lower.match(/(?:metaphors?|similes?|images?|imagery)\s+(?:for|about)\s+(?:my\s+|being\s+)?([a-z' ]+)/)
  if (metaphor) return { kind: 'metaphor', feeling: metaphor[1].trim() }
  return { kind: 'coach', question: text.trim() }
}
