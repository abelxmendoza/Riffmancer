import type { ScaleName } from '../beatmaker/theory'
import type { SongEdit } from './edit'

/**
 * Moods and moments: a way in for people who don't know genre names. Someone who has never heard
 * of darkwave still knows "club at 2am". Each mood picks a genre (or style), a tempo and a key,
 * and sometimes a sound; Fret writes a whole song from it.
 */
export interface Mood {
  id: string
  emoji: string
  label: string
  /** Plain words that mean this mood in a chat message. */
  words: RegExp
  genre?: string
  style?: string
  bpm: number
  scale: ScaleName
  sounds?: Partial<Record<'bass' | 'chords' | 'lead' | 'drums', string>>
  /** What Fret says about it. */
  pitch: string
}

export const MOODS: Mood[] = [
  { id: 'club-2am', emoji: '🖤', label: 'Club at 2am', words: /\b(2|two) ?am\b|\bgoth club\b|\bdark (club|dance ?floor)\b|\blate night club\b/, style: 'darkwave', bpm: 128, scale: 'minor', pitch: 'cold synths, a driving bass and a four-on-the-floor kick' },
  { id: 'night-drive', emoji: '🌃', label: 'Driving at night', words: /\b(night ?drive|driving at night|late night drive|cruising at night|highway at night)\b/, genre: 'darksynth', bpm: 108, scale: 'minor', pitch: 'big dark synths and a growling bass, like a chase scene' },
  { id: 'heartbroken', emoji: '💔', label: 'Heartbroken', words: /\b(heart ?broken|heartbreak|break ?up|broke up|missing (her|him|them|you)|lonely|sad)\b/, style: 'goth-rock', bpm: 112, scale: 'minor', sounds: { chords: 'chorused clean guitars, spacey, dark', drums: 'drum machine, roomy, soft' }, pitch: 'chorused guitars, a melodic bass and lots of space' },
  { id: 'angry', emoji: '😤', label: 'Angry', words: /\b(angry|rage|furious|pissed( off)?|mad as hell|so mad|hate everything)\b/, genre: 'metal-thrash', bpm: 186, scale: 'phrygian', pitch: 'fast palm-muted riffs and pounding double kicks' },
  { id: 'rebel', emoji: '✊', label: 'Rebel', words: /\b(rebel(lious)?|riot|protest|f(uc)?k the system|anti[- ]?everything)\b/, genre: 'punk', bpm: 176, scale: 'minor', pitch: 'loud, fast and raw' },
  { id: 'workout', emoji: '⚡', label: 'Workout', words: /\b(work ?out|gym|running|run(ning)? music|training|hype|pump(ed)? up)\b/, genre: 'drum-and-bass', bpm: 174, scale: 'minor', pitch: 'fast breakbeats and a heavy bass' },
  { id: 'party', emoji: '🎉', label: 'Summer party', words: /\b(party|summer|beach|perreo|dance with)\b/, genre: 'reggaeton', bpm: 94, scale: 'minor', pitch: 'the dembow bounce and a deep 808' },
  { id: 'haunted', emoji: '🕯️', label: 'Haunted', words: /\b(haunted|spooky|creepy|graveyard|ghost(s|ly)?|witch(y)?|halloween)\b/, genre: 'metal-doom', bpm: 70, scale: 'phrygian', pitch: 'slow, crushing, down-tuned riffs' },
  { id: 'dreamy', emoji: '☁️', label: 'Dreamy', words: /\b(dream(y)?|floating|hazy|underwater|daydream)\b/, style: 'shoegaze', bpm: 116, scale: 'major', pitch: 'walls of fuzzy guitar washed in reverb' },
  { id: 'unstoppable', emoji: '🔥', label: 'Unstoppable', words: /\b(unstoppable|epic|victory|battle|heroic|triumph(ant)?)\b/, genre: 'metal-power', bpm: 168, scale: 'minor', pitch: 'galloping drums and soaring riffs' },
]

/** A chat message about a feeling or moment, not a genre ("something for driving at night"). */
const ASKING = /\b(make|write|give|play|something|song|track|beat|music|tune|soundtrack|i feel|i'?m feeling|im feeling|feeling|vibe|mood|for)\b/

/** With a song loaded, "make the chorus sad" is an edit, so only a clear new-song ask counts. */
const NEW_SONG = /\b(make|write|give|play)( me)? (a|an|some|another|new)\b|\bsomething\b|\bsoundtrack\b|\bnew (song|track|beat)\b|\bi'?m feeling\b|\bi feel\b/

export function findMood(text: string, hasSong = false): Mood | undefined {
  const lower = text.toLowerCase()
  if (!ASKING.test(lower) || (hasSong && !NEW_SONG.test(lower))) return undefined
  return MOODS.find((mood) => mood.words.test(lower))
}

export function getMood(id: string): Mood | undefined {
  return MOODS.find((mood) => mood.id === id)
}

/** The new_song edit a mood writes. */
export function moodEdit(mood: Mood): SongEdit {
  return { type: 'new_song', genre: mood.genre, style: mood.style, bpm: mood.bpm, scale: mood.scale, sounds: mood.sounds }
}
