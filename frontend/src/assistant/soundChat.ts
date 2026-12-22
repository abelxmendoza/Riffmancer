import type { KitPatch, SynthPatch } from '../beatmaker/genres'
import type { SongEdit } from '../song/edit'
import { loadHistory, type SongHistory } from '../song/history'
import type { SongSamples } from '../song/samples'
import { drumVoiceAsks, nextSoundAsk, PART_WORDS, partIn, soundChoices, tryAsAsk } from '../song/soundSwap'
import type { SoundPart } from '../song/sound'
import type { SongSpec } from '../song/spec'
import type { MessageAction } from './fretChat'

/**
 * Fret's sound talk, one instrument at a time: "different drums", "deeper kick", "808 kick, live
 * snare", "save these drums as Basement kit", "use my Basement kit", "go back to the drums from
 * before", "make my drums sound like this". Pure apart from the saved-sounds store (localStorage).
 */

/** One part's sound, as saved or as it was in an earlier version. */
export interface SoundSnapshot {
  part: SoundPart
  patch?: SynthPatch
  kit?: KitPatch
  samples?: SongSamples
}

export interface SavedSound extends SoundSnapshot {
  name: string
  at: number
}

const KEY = 'riffmancer.mySounds'
const MAX_SAVED = 40

function storage(): Storage | undefined {
  try { return typeof localStorage === 'undefined' ? undefined : localStorage } catch { return undefined }
}

export function savedSounds(): SavedSound[] {
  try {
    const list = JSON.parse(storage()?.getItem(KEY) ?? '[]')
    return Array.isArray(list) ? list.filter((item) => item && typeof item.name === 'string' && typeof item.part === 'string') : []
  } catch { return [] }
}

export function saveSound(sound: SavedSound) {
  const rest = savedSounds().filter((item) => !(item.name.toLowerCase() === sound.name.toLowerCase() && item.part === sound.part))
  storage()?.setItem(KEY, JSON.stringify([sound, ...rest].slice(0, MAX_SAVED)))
}

export function deleteSavedSound(name: string, part: SoundPart) {
  storage()?.setItem(KEY, JSON.stringify(savedSounds().filter((item) => !(item.name === name && item.part === part))))
}

export function snapshotOf(song: SongSpec, part: SoundPart): SoundSnapshot {
  return part === 'drums' ? { part, kit: song.kit, samples: song.samples } : { part, patch: song.sounds[part] }
}

const sameSnapshot = (a: SoundSnapshot, b: SoundSnapshot) => JSON.stringify([a.patch, a.kit, a.samples ?? null]) === JSON.stringify([b.patch, b.kit, b.samples ?? null])

/** This part's sound in the most recent earlier version where it sounded different. */
export function earlierSound(history: SongHistory, part: SoundPart): { snapshot: SoundSnapshot; note: string } | undefined {
  const now = history.versions[history.index]?.song
  if (!now) return undefined
  const current = snapshotOf(now, part)
  for (let index = history.index - 1; index >= 0; index--) {
    const version = history.versions[index]
    // Only versions of this same song (a new song is a new band).
    if (version.song.title !== now.title) break
    const snapshot = snapshotOf(version.song, part)
    if (!sameSnapshot(snapshot, current)) return { snapshot, note: history.versions[index + 1]?.note ?? version.note }
  }
  return undefined
}

const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** "Try the drums as …" buttons for the next few sounds after a swap. */
export function soundOptionActions(song: SongSpec, part: SoundPart, count = 2): MessageAction[] {
  const word = part === 'lead' ? 'melody' : part
  return [
    ...soundChoices(song, part, count).map((description): MessageAction => ({ kind: 'ask', label: `Try ${description}`, text: `try the ${word} as ${description}` })),
    { kind: 'ask', label: 'Go back', text: `go back to the ${word} from before` },
  ]
}

export interface SoundReply {
  text: string
  edits: SongEdit[]
  /** The part that changed, for option buttons. */
  part?: SoundPart
  /** Show the next few choices for this part as buttons. */
  options?: boolean
  /** Open the listener to copy the tone from a recording or upload. */
  listenFx?: boolean
}

const LIKE_THIS = /\b(drums?|kit|bass|guitars?|keys|instruments?)\b.{0,30}\bsound (like|more like) (this|that|it|a song|my recording|the recording|the one i)\b|\bcopy (the|its|their) (drum|bass|guitar) (sound|tone)\b/
const SAVE = /\b(save|keep|remember|store)\b.{0,20}\b(this|these|the|that|my)\b.{0,12}\b(drums?|kit|bass|guitars?|chords?|keys|piano|lead|melody|synth)( sound| tone)?\b(?:.{0,8}\b(?:as|called|named)\s+["“]?([^"”]{1,40}?)["”]?\s*$)?/
const USE_SAVED = /\b(use|load|put on|bring back|switch to)\b.{0,10}\bmy\b\s+["“]?(.{1,40}?)["”]?\s*(sound|kit|tone)?\s*$/
const GO_BACK = /\b(go back to|bring back|back to|put back|restore|undo)\b.{0,15}\b(the |my )?(old |previous |last |earlier |other )?(drums?|kit|bass|guitars?|chords?|keys|piano|lead|melody|synth)\b(.{0,20}\b(sound|from before|before|again|it was)\b)?|\b(previous|last|old|earlier) (drums?|kit|bass|guitars?|keys|lead|melody|synth)( sound)?\b/

/** Fret's answer to a sound ask about one instrument, or undefined when it isn't one. */
export function soundReply(text: string, song: SongSpec | undefined, history: SongHistory = loadHistory()): SoundReply | undefined {
  const lower = text.toLowerCase().trim()

  if (LIKE_THIS.test(lower)) {
    return { text: '🎛️ Play it near your mic (or upload it), 20 seconds is plenty. I\'ll copy its tone: the kick weight, snare snap and room on the drums, and the closest bass rig and guitar effects. Only the sound carries over, never the notes.', edits: [], listenFx: true }
  }
  if (!song) return undefined

  const tried = tryAsAsk(lower)
  if (tried) return { text: '', edits: [{ type: 'next_sound', part: tried.part, description: tried.description }], part: tried.part, options: true }

  const save = lower.match(SAVE)
  if (save) {
    const part = partIn(save[3])!
    const name = (save[5] ?? '').trim() || `${cap(song.title)} ${PART_WORDS[part]}`
    saveSound({ ...snapshotOf(song, part), name: cap(name), at: Date.now() })
    return { text: `💾 Saved the ${PART_WORDS[part]} as "${cap(name)}". Say "use my ${cap(name)}" in any song to put it back on.`, edits: [] }
  }

  const back = GO_BACK.test(lower) ? partIn(lower) : undefined
  if (back) {
    const earlier = earlierSound(history, back)
    if (!earlier) return { text: `The ${PART_WORDS[back]} haven't sounded any different in this song yet, so there's nothing to go back to.`, edits: [] }
    return { text: '', edits: [{ type: 'restore_sound', ...earlier.snapshot, label: 'the sound from before' }], part: back }
  }

  const use = lower.match(USE_SAVED)
  if (use) {
    const wanted = use[2].replace(/\b(drums?|kit|bass|sound|tone)\b/g, '').trim()
    const saved = savedSounds()
    const match = saved.find((item) => item.name.toLowerCase() === use[2].trim()) ?? saved.find((item) => wanted && item.name.toLowerCase().includes(wanted))
    if (match) return { text: '', edits: [{ type: 'restore_sound', part: match.part, patch: match.patch, kit: match.kit, samples: match.samples, label: `your "${match.name}"` }], part: match.part }
    if (saved.length && /\b(sounds?|kit)\b/.test(lower)) return { text: `I don't have a saved sound called "${use[2]}". Yours: ${saved.slice(0, 8).map((item) => `${item.name} (${PART_WORDS[item.part]})`).join(', ')}.`, edits: [] }
  }

  // "a real snare" / "snare sample" / "another snare" belong to the Freesound sample search.
  if (/\b(real|recorded|samples?|freesound|another)\b/.test(lower)) return undefined

  const swap = nextSoundAsk(lower)
  if (swap) return { text: '', edits: [{ type: 'next_sound', part: swap }], part: swap, options: true }

  const drums = drumVoiceAsks(lower)
  if (drums) {
    return {
      text: '',
      edits: drums.map((ask): SongEdit => ({ type: 'drum_voice', target: ask.target, tweaks: ask.tweaks, ...(ask.source ? { source: ask.source } : {}) })),
      part: 'drums',
    }
  }
  return undefined
}

